"use strict";
/**
 * VFS Service - Configuration Module
 *
 * Handles workspace configuration and CLI arguments.
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseArgs = parseArgs;
exports.getDefaultWorkspacePath = getDefaultWorkspacePath;
exports.expandPath = expandPath;
const path_1 = __importDefault(require("path"));
const os_1 = __importDefault(require("os"));
const profile_1 = require("./profile");
/**
 * Parse command line arguments and environment variables.
 *
 * Precedence: `--workspace` / `-w` > `VFS_WORKSPACE` > default path.
 */
function parseArgs(args, env = process.env) {
    let workspacePath = getDefaultWorkspacePath({ env });
    let source = 'default';
    const envWorkspace = env.VFS_WORKSPACE?.trim();
    if (envWorkspace) {
        workspacePath = expandPath(envWorkspace);
        source = 'env';
    }
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '--workspace' || arg === '-w') {
            const value = args[i + 1];
            if (value) {
                workspacePath = expandPath(value);
                source = 'cli';
                i++; // Skip next argument (the value)
            }
        }
    }
    return {
        workspacePath,
        source,
    };
}
/**
 * Get the profile-derived default workspace path.
 *
 * The test profile never derives a data-home workspace; tests create their own
 * temporary workspace under the OS temporary directory.
 */
function getDefaultWorkspacePath(options = {}) {
    const env = options.env ?? process.env;
    const profile = options.profile ?? (0, profile_1.resolveProfile)({ env });
    const homedir = options.homedir ?? os_1.default.homedir();
    if (profile === 'test') {
        return path_1.default.join(os_1.default.tmpdir(), 'bmr-test-workspace');
    }
    const home = (0, profile_1.resolveDataHome)(env, homedir);
    return (0, profile_1.profilePaths)(home, profile).workspacePath;
}
/**
 * Expand ~ to home directory
 */
function expandPath(filePath) {
    if (filePath.startsWith('~')) {
        return path_1.default.join(os_1.default.homedir(), filePath.slice(1));
    }
    return filePath;
}
//# sourceMappingURL=config.js.map