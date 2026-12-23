import fs from 'node:fs';
import path from 'node:path';

/** @type {Map<string, { directory: string, name: string } | null>} */
const packages = new Map();

/**
 * What tells a module apart from every other in the program, the same on every
 * machine: its path in its package, after the package's name. The types of the
 * module's `component` declarations have it, in declaration files too.
 *
 * @param {string} file_name
 * @returns {string}
 */
export function get_module_id(file_name) {
	const owner = find_package(path.dirname(file_name));
	const file = owner ? path.relative(owner.directory, file_name) : path.basename(file_name);
	return [owner?.name, file.split(path.sep).join('/')].filter(Boolean).join('/');
}

/**
 * @param {string} directory
 * @returns {{ directory: string, name: string } | null}
 */
function find_package(directory) {
	const known = packages.get(directory);
	if (known !== undefined) return known;
	const parent = path.dirname(directory);
	const found = read_package(directory) ?? (parent === directory ? null : find_package(parent));
	packages.set(directory, found);
	return found;
}

/** @param {string} directory */
function read_package(directory) {
	try {
		const { name } = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
		return { directory, name: typeof name === 'string' ? name : '' };
	} catch {
		return null;
	}
}
