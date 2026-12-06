"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROCESS_MEDIA_BATCH_LIMIT = void 0;
exports.processMediaBatch = processMediaBatch;
const ai_1 = require("ai");
const media_eligibility_1 = require("./media-eligibility");
exports.PROCESS_MEDIA_BATCH_LIMIT = 50;
function uniqueHashes(raw) {
    if (!Array.isArray(raw))
        return [];
    const seen = new Set();
    for (const entry of raw) {
        if (typeof entry !== 'string')
            continue;
        const hash = entry.trim();
        if (hash)
            seen.add(hash);
    }
    return [...seen];
}
function uniqueActions(raw) {
    if (!Array.isArray(raw) || raw.length === 0)
        return ['classify', 'rename'];
    const actions = new Set();
    for (const entry of raw) {
        if (entry === 'classify' || entry === 'rename')
            actions.add(entry);
    }
    return [...actions];
}
function parseVisionTarget(raw) {
    if (raw === undefined || raw === null)
        return undefined;
    if (typeof raw !== 'object')
        throw new Error('vision must be an object');
    const record = raw;
    const model = typeof record.model === 'string' ? record.model.trim() : '';
    const endpoint = typeof record.endpoint === 'string' ? record.endpoint.trim().replace(/\/+$/, '') : '';
    if (!model || !endpoint)
        throw new Error('vision endpoint and model are required');
    let url;
    try {
        url = new URL(endpoint);
    }
    catch {
        throw new Error('vision endpoint is invalid');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('vision endpoint must be http(s)');
    }
    const hostname = url.hostname.toLowerCase();
    if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname)) {
        throw new Error('vision endpoint must be local');
    }
    return { endpoint, model };
}
function errorMessage(error) {
    return error instanceof Error ? error.message : String(error);
}
async function processMediaBatch(dependencies, params) {
    const { api, ai, events } = dependencies;
    const requestedHashes = uniqueHashes(params.hashes);
    const actions = uniqueActions(params.actions);
    const vision = parseVisionTarget(params.vision);
    const hashes = requestedHashes.slice(0, exports.PROCESS_MEDIA_BATCH_LIMIT);
    if (hashes.length === 0)
        throw new Error('hashes is required');
    if (actions.length === 0)
        throw new Error('actions must contain classify or rename');
    const gate = new media_eligibility_1.MediaEligibilityGate(api);
    const results = [];
    let tagsChanged = false;
    for (const hash of hashes) {
        const metadata = api.getMetadata(hash);
        if (!metadata) {
            results.push({ hash, status: 'skipped', actions, reason: 'media not found' });
            continue;
        }
        if (metadata.is_deleted === 1) {
            results.push({ hash, status: 'skipped', actions, reason: 'media is in the trash' });
            continue;
        }
        const eligibility = gate.evaluate(hash);
        if (!eligibility?.eligible) {
            results.push({
                hash,
                status: 'skipped',
                actions,
                reason: eligibility?.message ?? 'media is not eligible for AI processing',
            });
            continue;
        }
        const result = { hash, status: 'processed', actions };
        for (const action of actions) {
            try {
                if (action === 'classify') {
                    const classification = vision
                        ? await ai.classifyTagsByHash(hash, vision)
                        : await ai.classifyTagsByHash(hash);
                    if (classification.tags.length === 0)
                        throw new Error('AI returned no tags');
                    const applied = api.applyClassification({
                        hash,
                        tags: classification.tags,
                        aliases: classification.aliases,
                        confidence: classification.confidence,
                        modelUsed: classification.model,
                    });
                    result.tags = applied.tags;
                    tagsChanged = true;
                }
                else {
                    const rename = vision ? await ai.renameByHash(hash, vision) : await ai.renameByHash(hash);
                    if (!rename.suggestedName || rename.suggestedName === hash) {
                        throw new Error('AI returned no usable filename');
                    }
                    api.updateMetadata({ hash, updates: { ai_filename: rename.suggestedName } });
                    result.filename = rename.suggestedName;
                }
            }
            catch (error) {
                result.status = (0, ai_1.isUnprocessableMediaError)(error) ? 'skipped' : 'failed';
                result.reason = errorMessage(error);
            }
        }
        results.push(result);
    }
    if (tagsChanged)
        events.emit('tags:updated', {});
    const counts = { processed: 0, skipped: 0, failed: 0 };
    for (const result of results)
        counts[result.status] += 1;
    return {
        requested: requestedHashes.length,
        included: hashes.length,
        ...counts,
        results,
    };
}
//# sourceMappingURL=media-processing.js.map