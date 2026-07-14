import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
    addTagsToList,
    applyBatchTagOperations,
    normalizeTagList,
    removeTagsFromList
} from '../src/tagBatch';
import type { GithubRepository, UserRepoEnhancements } from '../src/types';

test('normalizeTagList 去空白、去空值并按小写去重', () => {
    assert.deepEqual(
        normalizeTagList([' AI ', 'tools', 'ai', '', '  Tools ']),
        ['AI', 'tools']
    );
});

test('addTagsToList 以并集方式追加标签', () => {
    const result = addTagsToList(['AI', 'web'], ['ai', 'tools', '  ']);
    assert.equal(result.changed, true);
    assert.deepEqual(result.tags, ['AI', 'web', 'tools']);
});

test('removeTagsFromList 按大小写不敏感移除标签', () => {
    const result = removeTagsFromList(['AI', 'web', 'tools'], ['ai', 'missing']);
    assert.equal(result.changed, true);
    assert.deepEqual(result.tags, ['web', 'tools']);
});

test('applyBatchTagOperations 批量添加与移除且保留其他增强字段', () => {
    const enhancements: Record<number, UserRepoEnhancements> = {
        1: {
            notes: 'keep-me',
            tags: ['AI', 'todo'],
            linked_note: 'notes/a.md'
        },
        2: {
            notes: '',
            tags: ['todo']
        },
        3: {
            notes: 'untouched',
            tags: ['web']
        }
    };

    const repositoriesById = new Map<number, GithubRepository>([
        [1, {
            id: 1,
            node_id: 'n1',
            name: 'repo-one',
            full_name: 'owner/repo-one',
            private: false,
            owner: { login: 'owner', avatar_url: '' },
            html_url: 'https://github.com/owner/repo-one',
            description: 'one',
            fork: false,
            url: 'https://api.github.com/repos/owner/repo-one',
            stargazers_count: 1,
            watchers_count: 1,
            language: 'TypeScript',
            forks_count: 0,
            open_issues_count: 0,
            topics: [],
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-02T00:00:00Z',
            pushed_at: '2024-01-02T00:00:00Z'
        }],
        [4, {
            id: 4,
            node_id: 'n4',
            name: 'repo-four',
            full_name: 'owner/repo-four',
            private: false,
            owner: { login: 'owner', avatar_url: '' },
            html_url: 'https://github.com/owner/repo-four',
            description: 'four',
            fork: false,
            url: 'https://api.github.com/repos/owner/repo-four',
            stargazers_count: 4,
            watchers_count: 4,
            language: 'Rust',
            forks_count: 0,
            open_issues_count: 0,
            topics: [],
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-02T00:00:00Z',
            pushed_at: '2024-01-02T00:00:00Z'
        }]
    ]);

    const result = applyBatchTagOperations({
        userEnhancements: enhancements,
        repositoryIds: [1, 2, 4],
        tagsToAdd: ['tools', 'ai'],
        tagsToRemove: ['todo'],
        repositoriesById,
        nowIso: '2026-07-14T00:00:00.000Z'
    });

    assert.equal(result.affectedRepositoryCount, 3);
    assert.equal(result.repositoriesWithAddedTags, 3);
    assert.equal(result.repositoriesWithRemovedTags, 2);

    assert.deepEqual(result.userEnhancements[1].tags, ['AI', 'tools']);
    assert.equal(result.userEnhancements[1].notes, 'keep-me');
    assert.equal(result.userEnhancements[1].linked_note, 'notes/a.md');
    assert.equal(result.userEnhancements[1].repoSnapshot?.full_name, 'owner/repo-one');

    assert.deepEqual(result.userEnhancements[2].tags, ['tools', 'ai']);
    assert.deepEqual(result.userEnhancements[3].tags, ['web']);
    assert.deepEqual(result.userEnhancements[4].tags, ['tools', 'ai']);
    assert.equal(result.userEnhancements[4].repoSnapshot?.full_name, 'owner/repo-four');
});

test('applyBatchTagOperations 无变更时不影响仓库计数', () => {
    const enhancements: Record<number, UserRepoEnhancements> = {
        1: {
            notes: '',
            tags: ['AI']
        }
    };

    const result = applyBatchTagOperations({
        userEnhancements: enhancements,
        repositoryIds: [1],
        tagsToAdd: ['ai'],
        tagsToRemove: ['missing']
    });

    assert.equal(result.affectedRepositoryCount, 0);
    assert.deepEqual(result.userEnhancements[1].tags, ['AI']);
});
