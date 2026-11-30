import { describe, expect, it } from 'vitest';
import {
	analyzeCss,
	parseStyle,
	prepareStylesheetForRender,
	renderStylesheets,
} from '../../src/index.js';

describe('renderStylesheets', function () {
	it('drops a long run or chain of bare :globals in linear time', function () {
		// Whether an escape before them meets the whitespace after them is read
		// back once, from the last whose whitespace the output keeps. Four times
		// the input then takes about four times as long, where reading back from
		// each :global took sixteen times as long (2.4 s for 10,000 and 37 s for
		// 40,000). The best of two runs, and a floor, keep the bound under load.
		/**
		 * @param {string} global
		 * @param {number} n
		 */
		const time = (global, n) => {
			const css = `:global.wrap${global.repeat(n)} .icon { color: red; }`;
			let best = Infinity;
			for (let run = 0; run < 2; run++) {
				const start = performance.now();
				const sheet = parseStyle(css, { filename: 'App.tsrx', line: 1, column: 0 }, {});
				analyzeCss(sheet);
				prepareStylesheetForRender(sheet, 'theme');
				expect(renderStylesheets([sheet])).toBe('.wrap .icon { color: red; }');
				best = Math.min(best, performance.now() - start);
			}
			return best;
		};
		for (const global of [':global', ' :global']) {
			const short = time(global, 10_000);
			const long = time(global, 40_000);
			expect(long, `${global}: 10,000 ${short} ms, 40,000 ${long} ms`).toBeLessThan(
				Math.max(6000, 8 * short),
			);
		}
	}, 300_000);
});
