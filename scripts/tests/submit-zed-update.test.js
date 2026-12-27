import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { submitZedUpdate } from '../submit-zed-update.js';

const tag = '@tsrx/zed-plugin@0.1.39';
const notes = `Release notes:\n\nhttps://github.com/tsrx-org/tsrx/releases/tag/${tag}`;
const pushed_commit = 'repos/leonidaz/extensions/commits/tsrx-v0.1.39';
const fork_refs = 'repos/leonidaz/extensions/git/refs/heads';
const registry_pulls = 'repos/zed-industries/extensions/pulls';
const text = ['-f', 'title=Update tsrx to v0.1.39', '-f', `body=${notes}`];
const open_pull = [registry_pulls, '-f', 'base=main', '-f', 'head=leonidaz:tsrx-v0.1.39', ...text];
const remove_branch = ['-X', 'DELETE', `${fork_refs}/tsrx-v0.1.39`];

/** @param {number} number @param {string} headRefName */
const pull = (number, headRefName) => ({ number, headRefName, url: `https://zed.test/${number}` });

/**
 * Runs the script against a registry with these open pull requests.
 * @param {ReturnType<typeof pull>[]} open
 * @param {...string} failing the API paths that GitHub refuses
 */
function submit(open, ...failing) {
	/** @type {string[][]} */
	const writes = [];
	const run = () =>
		submitZedUpdate(tag, ([command, ...args]) => {
			if (command === 'pr') return JSON.stringify(open);
			const refused = failing.find((path) => args.includes(path));
			if (args[0] === pushed_commit) {
				if (refused) throw new Error(`Not Found: ${refused}`);
				const message = `Update tsrx to v0.1.39\n\n${notes}`;
				return JSON.stringify({ sha: 'abc123', commit: { message } });
			}
			writes.push(args);
			if (refused) throw new Error(`Not Found: ${refused}`);
			return JSON.stringify({ html_url: 'https://zed.test/new' });
		});
	return { run, writes };
}

describe('submitting a Zed extension release', () => {
	it('opens a pull request from the pushed branch when none is open', () => {
		const { run, writes } = submit([]);
		expect(run()).toEqual({ url: 'https://zed.test/new', replaced: [] });
		expect(writes).toEqual([open_pull]);
	});

	it('moves the oldest open pull request to the version instead of opening one', () => {
		const { run, writes } = submit([
			pull(8380, 'tsrx-v0.1.8'),
			pull(8334, 'tsrx-v0.1.5'),
			pull(8344, 'tsrx-v0.1.6'),
		]);
		expect(run()).toEqual({
			url: 'https://zed.test/8334',
			replaced: ['https://zed.test/8344', 'https://zed.test/8380'],
		});
		expect(writes).toEqual([
			['-X', 'PATCH', `${fork_refs}/tsrx-v0.1.5`, '-f', 'sha=abc123', '-F', 'force=true'],
			['-X', 'PATCH', `${registry_pulls}/8334`, ...text],
			remove_branch,
		]);
	});

	it("leaves the account's pull requests for other extensions alone", () => {
		const { run, writes } = submit([pull(9001, 'other-extension-v1.0.0')]);
		run();
		expect(writes).toEqual([open_pull]);
	});

	it.each([
		['reading the pushed commit', [], pushed_commit],
		['opening', [], registry_pulls],
		['updating', [pull(8334, 'tsrx-v0.1.5')], `${registry_pulls}/8334`],
	])('removes the pushed branch when %s fails, so that a rerun can push it', (_, open, path) => {
		const { run, writes } = submit(open, path);
		expect(run).toThrow(`Not Found: ${path}`);
		expect(writes.at(-1)).toEqual(remove_branch);
	});

	it('reports why it failed even when it cannot remove the pushed branch', () => {
		const { run } = submit([], registry_pulls, `${fork_refs}/tsrx-v0.1.39`);
		expect(run).toThrow(`Not Found: ${registry_pulls}`);
	});

	it("keeps the branch when it is the open pull request's own", () => {
		const { run, writes } = submit([pull(9002, 'tsrx-v0.1.39')]);
		expect(run().url).toBe('https://zed.test/9002');
		expect(writes).not.toContainEqual(remove_branch);
	});
});

describe('the Zed release in the Publish workflow', () => {
	it('pushes the update without a pull request and then submits it', () => {
		const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
		const workflow = readFileSync(join(root, '.github/workflows/publish.yml'), 'utf8');
		const job = workflow.slice(
			workflow.indexOf('  publish-zed:'),
			workflow.indexOf('  publish-intellij-plugin:'),
		);
		const push = job.indexOf('create-pullrequest: false');
		expect(push).toBeGreaterThan(job.indexOf('uses: huacnlee/zed-extension-action@'));
		expect(job.indexOf('run: node scripts/submit-zed-update.js "$ZED_TAG"')).toBeGreaterThan(push);
	});
});
