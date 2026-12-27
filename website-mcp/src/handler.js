import { handleTSRXMcpNodeRequest } from '@tsrx/mcp';

// Each name is written out in an `import()`, because a serverless bundler only
// ships the packages it can find in the source.
const compilers = {
	'@tsrx/ripple': () => import('@tsrx/ripple'),
	'@tsrx/react': () => import('@tsrx/react'),
	'@tsrx/preact': () => import('@tsrx/preact'),
	'@tsrx/solid': () => import('@tsrx/solid'),
	'@tsrx/vue': () => import('@tsrx/vue'),
	'@tsrx/hono': () => import('@tsrx/hono'),
	'@tsrx/hono/dom': () => import('@tsrx/hono/dom'),
};

/**
 * Handle a Node HTTP request for the TSRX MCP endpoint.
 *
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export async function handleRequest(req, res) {
	await handleTSRXMcpNodeRequest(req, res, {
		bearerToken: process.env.TSRX_MCP_BEARER_TOKEN,
		corsOrigin: process.env.TSRX_MCP_CORS_ORIGIN,
		compilers,
	});
}
