import type { GithubRepository, UserEnhancementRepoSnapshot, UserRepoEnhancements } from './types';
import { buildEnhancementRepoSnapshot } from './userEnhancementCleanup';

export type UserEnhancementsMap = Record<number, UserRepoEnhancements>;

export interface BatchTagApplyResult {
    userEnhancements: UserEnhancementsMap;
    affectedRepositoryCount: number;
    repositoriesWithAddedTags: number;
    repositoriesWithRemovedTags: number;
}

/**
 * 规范化标签列表：去空白、去空值、按小写去重并保留首次出现的写法。
 */
export function normalizeTagList(tags: string[] | null | undefined): string[] {
    if (!Array.isArray(tags) || tags.length === 0) {
        return [];
    }

    const normalizedTags: string[] = [];
    const seen = new Set<string>();

    tags.forEach((tag) => {
        const trimmedTag = typeof tag === 'string' ? tag.trim() : '';
        if (!trimmedTag) {
            return;
        }

        const normalizedKey = trimmedTag.toLowerCase();
        if (seen.has(normalizedKey)) {
            return;
        }

        seen.add(normalizedKey);
        normalizedTags.push(trimmedTag);
    });

    return normalizedTags;
}

/**
 * 向标签列表追加标签（并集，大小写不敏感）。
 */
export function addTagsToList(
    currentTags: string[] | null | undefined,
    tagsToAdd: string[] | null | undefined
): { tags: string[]; changed: boolean } {
    const baseTags = normalizeTagList(currentTags);
    const incomingTags = normalizeTagList(tagsToAdd);
    if (incomingTags.length === 0) {
        return { tags: baseTags, changed: false };
    }

    const nextTags = [...baseTags];
    const seen = new Set(baseTags.map((tag) => tag.toLowerCase()));
    let changed = false;

    incomingTags.forEach((tag) => {
        const normalizedKey = tag.toLowerCase();
        if (seen.has(normalizedKey)) {
            return;
        }
        seen.add(normalizedKey);
        nextTags.push(tag);
        changed = true;
    });

    return { tags: nextTags, changed };
}

/**
 * 从标签列表移除指定标签（大小写不敏感）。
 */
export function removeTagsFromList(
    currentTags: string[] | null | undefined,
    tagsToRemove: string[] | null | undefined
): { tags: string[]; changed: boolean } {
    const baseTags = normalizeTagList(currentTags);
    const removeSet = new Set(normalizeTagList(tagsToRemove).map((tag) => tag.toLowerCase()));
    if (removeSet.size === 0 || baseTags.length === 0) {
        return { tags: baseTags, changed: false };
    }

    const nextTags = baseTags.filter((tag) => !removeSet.has(tag.toLowerCase()));
    return {
        tags: nextTags,
        changed: nextTags.length !== baseTags.length
    };
}

function cloneUserEnhancements(userEnhancements: UserEnhancementsMap | null | undefined): UserEnhancementsMap {
    const source = userEnhancements || {};
    const cloned: UserEnhancementsMap = {};

    Object.entries(source).forEach(([repoIdKey, enhancement]) => {
        const repoId = Number(repoIdKey);
        if (!Number.isFinite(repoId)) {
            return;
        }

        cloned[repoId] = {
            notes: enhancement?.notes || '',
            tags: Array.isArray(enhancement?.tags) ? [...enhancement.tags] : [],
            linked_note: enhancement?.linked_note,
            project_links: Array.isArray(enhancement?.project_links)
                ? enhancement.project_links.map((link) => ({ ...link }))
                : undefined,
            repoSnapshot: enhancement?.repoSnapshot
                ? { ...enhancement.repoSnapshot }
                : undefined
        };
    });

    return cloned;
}

/**
 * 对指定仓库批量添加/移除标签。
 * 只修改 tags 字段，notes / linked_note / project_links 保持不变。
 */
export function applyBatchTagOperations(options: {
    userEnhancements: UserEnhancementsMap | null | undefined;
    repositoryIds: number[];
    tagsToAdd?: string[] | null;
    tagsToRemove?: string[] | null;
    repositoriesById?: Map<number, GithubRepository>;
    nowIso?: string;
}): BatchTagApplyResult {
    const nextEnhancements = cloneUserEnhancements(options.userEnhancements);
    const tagsToAdd = normalizeTagList(options.tagsToAdd);
    const tagsToRemove = normalizeTagList(options.tagsToRemove);
    const nowIso = options.nowIso || new Date().toISOString();

    let affectedRepositoryCount = 0;
    let repositoriesWithAddedTags = 0;
    let repositoriesWithRemovedTags = 0;

    if (tagsToAdd.length === 0 && tagsToRemove.length === 0) {
        return {
            userEnhancements: nextEnhancements,
            affectedRepositoryCount: 0,
            repositoriesWithAddedTags: 0,
            repositoriesWithRemovedTags: 0
        };
    }

    const uniqueRepoIds = Array.from(new Set(
        options.repositoryIds.filter((repoId) => Number.isFinite(repoId))
    ));

    uniqueRepoIds.forEach((repoId) => {
        const existing = nextEnhancements[repoId];
        const currentTags = existing?.tags || [];

        const removeResult = removeTagsFromList(currentTags, tagsToRemove);
        const addResult = addTagsToList(removeResult.tags, tagsToAdd);
        const changed = removeResult.changed || addResult.changed;
        if (!changed) {
            return;
        }

        let repoSnapshot: UserEnhancementRepoSnapshot | undefined = existing?.repoSnapshot;
        const repository = options.repositoriesById?.get(repoId);
        if (repository) {
            repoSnapshot = buildEnhancementRepoSnapshot(repository, nowIso);
        }

        nextEnhancements[repoId] = {
            notes: existing?.notes || '',
            tags: addResult.tags,
            linked_note: existing?.linked_note,
            project_links: existing?.project_links,
            repoSnapshot
        };

        affectedRepositoryCount += 1;
        if (addResult.changed) {
            repositoriesWithAddedTags += 1;
        }
        if (removeResult.changed) {
            repositoriesWithRemovedTags += 1;
        }
    });

    return {
        userEnhancements: nextEnhancements,
        affectedRepositoryCount,
        repositoriesWithAddedTags,
        repositoriesWithRemovedTags
    };
}
