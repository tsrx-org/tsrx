import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REGISTRY = 'zed-industries/extensions';
const FORK_OWNER = 'leonidaz';
const FORK = `${FORK_OWNER}/extensions`;

/**
 * Submits a Zed extension release to the registry, from the `tsrx-v<version>`
 * branch that the Publish workflow pushed to the fork.
 *
 * The registry seems to limit how many pull requests an account can have open:
 * GitHub answered "Not Found" to a fourth. They can wait there for weeks, so a
 * release moves the open one to its version, which also keeps its place in the
 * queue. It opens a pull request only when there is none.
 *
 * Usage: node scripts/submit-zed-update.js <tag>
 *
 * @param {string} tag `@tsrx/zed-plugin@<version>`
 * @param {(args: string[]) => string} [gh] runs the GitHub CLI and returns its output
 * @returns {{ url: string, replaced: string[] }} the pull request, and the URLs of
 * other open ones, for older versions
 */
export function submitZedUpdate(tag, gh = run_gh) {
	const branch = `tsrx-v${tag.slice(tag.lastIndexOf('@') + 1)}`;
	let keep_branch = false;
	try {
		const { sha, commit } = JSON.parse(gh(['api', `repos/${FORK}/commits/${branch}`]));
		const [title, ...paragraphs] = commit.message.split('\n\n');
		const text = ['-f', `title=${title}`, '-f', `body=${paragraphs.join('\n\n')}`];
		const [open, ...older] = open_updates(gh);
		if (!open) {
			const head = `${FORK_OWNER}:${branch}`;
			const created = gh([
				'api',
				`repos/${REGISTRY}/pulls`,
				'-f',
				'base=main',
				'-f',
				`head=${head}`,
				...text,
			]);
			keep_branch = true;
			return { url: JSON.parse(created).html_url, replaced: [] };
		}
		keep_branch = open.headRefName === branch;
		gh([
			'api',
			'-X',
			'PATCH',
			`repos/${FORK}/git/refs/heads/${open.headRefName}`,
			'-f',
			`sha=${sha}`,
			'-F',
			'force=true',
		]);
		gh(['api', '-X', 'PATCH', `repos/${REGISTRY}/pulls/${open.number}`, ...text]);
		return { url: open.url, replaced: older.map(({ url }) => url) };
	} finally {
		if (!keep_branch) remove_branch(branch, gh);
	}
}

/**
 * Removes a branch of the fork. A rerun of the job pushes it again, which fails if
 * it exists. An error here is only a warning, since it would hide the one that made
 * the job fail.
 * @param {string} branch
 * @param {(args: string[]) => string} gh
 */
function remove_branch(branch, gh) {
	try {
		gh(['api', '-X', 'DELETE', `repos/${FORK}/git/refs/heads/${branch}`]);
	} catch {
		console.log(`::warning::Could not remove ${branch} from ${FORK}. Remove it before a rerun.`);
	}
}

/**
 * The open pull requests for this extension, the oldest first.
 * @param {(args: string[]) => string} gh
 * @returns {Array<{ number: number, headRefName: string, url: string }>}
 */
function open_updates(gh) {
	const open = gh([
		'pr',
		'list',
		'--repo',
		REGISTRY,
		'--author',
		FORK_OWNER,
		'--state',
		'open',
		'--json',
		'number,headRefName,url',
	]);
	return JSON.parse(open)
		.filter(({ headRefName }) => headRefName.startsWith('tsrx-v'))
		.sort((a, b) => a.number - b.number);
}

/** @param {string[]} args */
function run_gh(args) {
	const result = spawnSync('gh', args, { encoding: 'utf8' });
	if (result.error) throw result.error;
	if (result.status !== 0) {
		throw new Error(
			`gh ${args.join(' ')} failed with exit code ${result.status}:\n${result.stderr}${result.stdout}`,
		);
	}
	return result.stdout;
}

const invoked_path = process.argv[1] ? resolve(process.argv[1]) : null;
if (invoked_path === fileURLToPath(import.meta.url)) {
	const [tag] = process.argv.slice(2);
	if (!tag) throw new Error('Usage: node scripts/submit-zed-update.js <tag>');
	const { url, replaced } = submitZedUpdate(tag);
	console.log(`Submitted ${tag} in ${url}.`);
	if (replaced.length > 0) {
		console.log(`::warning::${tag} replaces older pull requests. Close ${replaced.join(', ')}.`);
	}
}
