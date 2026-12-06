"use strict";
/**
 * Data profile resolution and workspace isolation.
 *
 * A profile is resolved exactly once per process and every durable path is
 * derived from it. Workspaces carry a marker file and are admitted by a
 * profile-specific matrix before they can be opened.
 *
 * This module is intentionally free of native or transport dependencies so it
 * can be shared by the vfs library, the app backend, and the desktop host.
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProfileIsolationError = exports.DATA_PROFILES = exports.WORKSPACE_MARKER_FILE = exports.DATA_HOME_LAYOUT_VERSION = exports.DATA_HOME_DIR_NAME = void 0;
exports.isDataProfile = isDataProfile;
exports.resolveProfile = resolveProfile;
exports.expandHomePath = expandHomePath;
exports.resolveDataHome = resolveDataHome;
exports.profilePaths = profilePaths;
exports.defaultPorts = defaultPorts;
exports.readDataHomeLayout = readDataHomeLayout;
exports.ensureDataHome = ensureDataHome;
exports.readProfileManifest = readProfileManifest;
exports.ensureProfileData = ensureProfileData;
exports.readWorkspaceMarker = readWorkspaceMarker;
exports.writeWorkspaceMarker = writeWorkspaceMarker;
exports.resolveForContainment = resolveForContainment;
exports.assertWorkspaceAdmitted = assertWorkspaceAdmitted;
const fs_1 = __importDefault(require("fs"));
const os_1 = __importDefault(require("os"));
const path_1 = __importDefault(require("path"));
exports.DATA_HOME_DIR_NAME = '.capture-browser';
exports.DATA_HOME_LAYOUT_VERSION = 1;
exports.WORKSPACE_MARKER_FILE = '.workspace-profile.json';
exports.DATA_PROFILES = ['production', 'development', 'test'];
class ProfileIsolationError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = 'ProfileIsolationError';
        this.code = code;
    }
}
exports.ProfileIsolationError = ProfileIsolationError;
function isDataProfile(value) {
    return typeof value === 'string' && exports.DATA_PROFILES.includes(value);
}
/**
 * Resolve the single data profile for this process.
 *
 * - An explicit valid `BMR_PROFILE` wins.
 * - Packaged builds default to production; everything else defaults to
 *   development.
 * - A non-packaged process asking for production must also set
 *   `BMR_ALLOW_REAL_DATA=1` (double opt-in).
 */
function resolveProfile(context = {}) {
    const env = context.env ?? process.env;
    const explicit = env.BMR_PROFILE?.trim();
    if (explicit) {
        if (!isDataProfile(explicit)) {
            throw new ProfileIsolationError('invalid-profile', `Invalid BMR_PROFILE "${explicit}"; supported values: ${exports.DATA_PROFILES.join(', ')}`);
        }
        if (explicit === 'production' &&
            context.isPackaged !== true &&
            env.BMR_ALLOW_REAL_DATA?.trim() !== '1') {
            throw new ProfileIsolationError('opt-in-required', 'Opening production data from a non-packaged build requires BMR_ALLOW_REAL_DATA=1 in addition to BMR_PROFILE=production');
        }
        return explicit;
    }
    return context.isPackaged === true ? 'production' : 'development';
}
function expandHomePath(value, homedir = os_1.default.homedir()) {
    if (value === '~')
        return homedir;
    if (value.startsWith('~/') || value.startsWith('~\\')) {
        return path_1.default.join(homedir, value.slice(2));
    }
    return value;
}
/**
 * Resolve the data home: `BMR_HOME` when set, otherwise
 * `~/.capture-browser`. Always returns an absolute path.
 */
function resolveDataHome(env = process.env, homedir = os_1.default.homedir()) {
    const configured = env.BMR_HOME?.trim();
    const raw = configured
        ? expandHomePath(configured, homedir)
        : path_1.default.join(homedir, exports.DATA_HOME_DIR_NAME);
    return path_1.default.resolve(raw);
}
/**
 * Derive every profile-scoped path from the data home and profile kind.
 */
function profilePaths(home, profile) {
    const root = path_1.default.join(home, profile);
    const paths = {
        home,
        profile,
        root,
        manifestPath: path_1.default.join(root, 'profile.json'),
        launcherPath: path_1.default.join(root, 'launcher.json'),
        userDataPath: path_1.default.join(root, 'user-data'),
        workspacePath: path_1.default.join(root, 'workspace'),
    };
    if (profile === 'development') {
        paths.archivePath = path_1.default.join(root, 'archive');
        paths.extensionProfilePath = path_1.default.join(root, 'extension-profile');
    }
    return paths;
}
function defaultPorts(profile, face) {
    if (profile === 'test') {
        return face === 'desktop' ? { ws: 0, http: 0, bridge: 0 } : { ws: 0, http: 0 };
    }
    if (face === 'desktop') {
        if (profile === 'production')
            return { ws: 18765, http: 18766, bridge: 18768 };
        return { ws: 18775, http: 18776, bridge: 18778 };
    }
    return profile === 'production' ? { ws: 8765, http: 8766 } : { ws: 9765, http: 9766 };
}
function writeJsonFile(filePath, value) {
    fs_1.default.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
}
function ensureDir(dirPath) {
    if (!fs_1.default.existsSync(dirPath)) {
        fs_1.default.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
    }
}
function readDataHomeLayout(home) {
    const layoutPath = path_1.default.join(home, 'layout.json');
    if (!fs_1.default.existsSync(layoutPath))
        return null;
    try {
        const parsed = JSON.parse(fs_1.default.readFileSync(layoutPath, 'utf-8'));
        const version = typeof parsed.version === 'number' ? parsed.version : NaN;
        if (!Number.isFinite(version)) {
            throw new ProfileIsolationError('invalid-layout', `Invalid data home layout at ${layoutPath}: missing numeric version`);
        }
        return {
            version,
            createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
        };
    }
    catch (error) {
        if (error instanceof ProfileIsolationError)
            throw error;
        throw new ProfileIsolationError('invalid-layout', `Invalid data home layout at ${layoutPath}: ${error instanceof Error ? error.message : String(error)}`);
    }
}
/**
 * Create the data home and its layout file when missing. Refuses a layout
 * version newer than this build understands.
 */
function ensureDataHome(home) {
    ensureDir(home);
    const existing = readDataHomeLayout(home);
    if (existing) {
        if (existing.version > exports.DATA_HOME_LAYOUT_VERSION) {
            throw new ProfileIsolationError('layout-version', `Data home ${home} uses layout version ${existing.version}, but this build supports up to ${exports.DATA_HOME_LAYOUT_VERSION}`);
        }
        return existing;
    }
    const layout = {
        version: exports.DATA_HOME_LAYOUT_VERSION,
        createdAt: new Date().toISOString(),
    };
    writeJsonFile(path_1.default.join(home, 'layout.json'), layout);
    return layout;
}
function readProfileManifest(home, profile) {
    const { manifestPath } = profilePaths(home, profile);
    if (!fs_1.default.existsSync(manifestPath))
        return null;
    try {
        const parsed = JSON.parse(fs_1.default.readFileSync(manifestPath, 'utf-8'));
        if (!isDataProfile(parsed.kind)) {
            throw new ProfileIsolationError('invalid-marker', `Invalid profile manifest at ${manifestPath}: unsupported kind`);
        }
        if (parsed.kind !== profile) {
            throw new ProfileIsolationError('marker-mismatch', `Profile manifest at ${manifestPath} declares ${parsed.kind}, expected ${profile}`);
        }
        return {
            kind: parsed.kind,
            createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
            ...(typeof parsed.appVersion === 'string' ? { appVersion: parsed.appVersion } : {}),
        };
    }
    catch (error) {
        if (error instanceof ProfileIsolationError)
            throw error;
        throw new ProfileIsolationError('invalid-marker', `Invalid profile manifest at ${manifestPath}: ${error instanceof Error ? error.message : String(error)}`);
    }
}
/**
 * Create the profile subtree: profile manifest, user data, default workspace
 * with a marker, and (for development) archive and extension profile.
 * Idempotent and non-destructive.
 */
function ensureProfileData(home, profile, options = {}) {
    ensureDataHome(home);
    const paths = profilePaths(home, profile);
    ensureDir(paths.root);
    ensureDir(paths.userDataPath);
    if (!fs_1.default.existsSync(paths.manifestPath)) {
        const manifest = {
            kind: profile,
            createdAt: new Date().toISOString(),
            ...(options.appVersion ? { appVersion: options.appVersion } : {}),
        };
        writeJsonFile(paths.manifestPath, manifest);
    }
    else {
        readProfileManifest(home, profile);
    }
    ensureDir(paths.workspacePath);
    const marker = readWorkspaceMarker(paths.workspacePath);
    if (!marker) {
        writeWorkspaceMarker(paths.workspacePath, profile);
    }
    else if (marker.profile !== profile) {
        throw new ProfileIsolationError('marker-mismatch', `Workspace ${paths.workspacePath} is marked ${marker.profile}, expected ${profile}`);
    }
    if (paths.archivePath)
        ensureDir(paths.archivePath);
    if (paths.extensionProfilePath)
        ensureDir(paths.extensionProfilePath);
    return paths;
}
/**
 * Read the workspace marker. Missing markers return null; malformed markers
 * are refused rather than silently downgraded.
 */
function readWorkspaceMarker(workspacePath) {
    const markerPath = path_1.default.join(workspacePath, exports.WORKSPACE_MARKER_FILE);
    if (!fs_1.default.existsSync(markerPath))
        return null;
    try {
        const parsed = JSON.parse(fs_1.default.readFileSync(markerPath, 'utf-8'));
        if (!isDataProfile(parsed.profile)) {
            throw new ProfileIsolationError('invalid-marker', `Invalid workspace marker at ${markerPath}: unsupported profile`);
        }
        return {
            profile: parsed.profile,
            createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
        };
    }
    catch (error) {
        if (error instanceof ProfileIsolationError)
            throw error;
        throw new ProfileIsolationError('invalid-marker', `Invalid workspace marker at ${markerPath}: ${error instanceof Error ? error.message : String(error)}`);
    }
}
function writeWorkspaceMarker(workspacePath, profile) {
    ensureDir(workspacePath);
    const marker = { profile, createdAt: new Date().toISOString() };
    const markerPath = path_1.default.join(workspacePath, exports.WORKSPACE_MARKER_FILE);
    const tempPath = `${markerPath}.${process.pid}.${Date.now()}.tmp`;
    fs_1.default.writeFileSync(tempPath, `${JSON.stringify(marker, null, 2)}\n`, { mode: 0o600 });
    fs_1.default.renameSync(tempPath, markerPath);
    return marker;
}
/**
 * Resolve a path for containment checks. Existing paths are fully resolved
 * (which follows symlinks); missing paths are anchored at their nearest
 * existing ancestor.
 */
function resolveForContainment(target) {
    let current = path_1.default.resolve(target);
    const tail = [];
    for (let depth = 0; depth < 64; depth += 1) {
        try {
            const real = fs_1.default.realpathSync(current);
            return path_1.default.join(real, ...tail.reverse());
        }
        catch {
            const parent = path_1.default.dirname(current);
            if (parent === current) {
                return path_1.default.resolve(target);
            }
            tail.push(path_1.default.basename(current));
            current = parent;
        }
    }
    return path_1.default.resolve(target);
}
function assertInside(child, parent, message) {
    const relative = path_1.default.relative(parent, child);
    if (!relative || relative.startsWith('..') || path_1.default.isAbsolute(relative)) {
        throw new ProfileIsolationError('containment', message);
    }
}
/**
 * Apply the profile admission matrix. Throws `ProfileIsolationError` on a
 * marker mismatch, missing development/test marker, or containment violation.
 */
function assertWorkspaceAdmitted(options) {
    const workspacePath = path_1.default.resolve(options.workspacePath);
    const marker = readWorkspaceMarker(workspacePath);
    const realPath = resolveForContainment(workspacePath);
    if (marker && marker.profile !== options.profile) {
        throw new ProfileIsolationError('marker-mismatch', `Workspace ${workspacePath} is marked ${marker.profile}, but the running profile is ${options.profile}`);
    }
    if (options.profile === 'production') {
        return { marker, adopted: marker === null, realPath };
    }
    if (options.profile === 'development') {
        if (!options.dataHome) {
            throw new ProfileIsolationError('missing-data-home', 'Development workspace admission requires the data home');
        }
        const developmentRoot = resolveForContainment(path_1.default.join(options.dataHome, 'development'));
        assertInside(realPath, developmentRoot, `Development workspace ${workspacePath} must stay inside ${developmentRoot}`);
    }
    else {
        const tmpRoot = resolveForContainment(options.tmpDir ?? os_1.default.tmpdir());
        assertInside(realPath, tmpRoot, `Test workspace ${workspacePath} must stay inside ${tmpRoot}`);
    }
    if (!marker && options.requireMarker !== false) {
        throw new ProfileIsolationError('marker-missing', `Workspace ${workspacePath} has no ${exports.WORKSPACE_MARKER_FILE} marker for the ${options.profile} profile`);
    }
    return { marker, adopted: false, realPath };
}
//# sourceMappingURL=profile.js.map