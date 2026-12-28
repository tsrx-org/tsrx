import { RuleTester } from 'eslint';
import rule from '../../src/rules/require-statement-container-body.js';
import * as parser from '@tsrx/eslint-parser';

const ruleTester = new RuleTester({
	languageOptions: {
		parser,
		parserOptions: {
			ecmaVersion: 2022,
			sourceType: 'module',
			ecmaFeatures: {
				jsx: true,
			},
		},
	},
});

ruleTester.run('require-statement-container-body', rule, {
	valid: [
		`component Title(text: string) @{ <h2>{text}</h2> }`,
		`component Title(text: string) renders Heading { return <Heading>{text}</Heading>; }`,
		{
			code: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element @{
					const initials = user.name.slice(0, 2).toUpperCase();

					<button title={user.name}>{initials}</button>
				}
			`,
		},
		{
			code: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element {
					return <span>{user.name}</span>;
				}
			`,
		},
		{
			code: `
				export function runTask() {
					const value = 1;
					console.log(value);
				}
			`,
		},
		{
			code: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element {
					<span>{user.name}</span>;

					const initials = user.name.slice(0, 2).toUpperCase();
					console.log(initials);
				}
			`,
		},
		{
			code: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element {
					<span>{user.name}</span>;
					<strong>{user.role}</strong>;
				}
			`,
		},
		{
			// A scoped <style> block is a child of the output fragment.
			code: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element @{
					const initials = user.name.slice(0, 2).toUpperCase();
					<>
						<style>
							button { color: red; }
						</style>
						<button title={user.name}>{initials}</button>
					</>
				}
			`,
		},
		{
			code: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element @{
					const initials = user.name.slice(0, 2).toUpperCase();
					<>
						<button title={user.name}>{initials}</button>
						<style>
							button { color: red; }
						</style>
					</>
				}
			`,
		},
		{
			code: `
				const theme = <style>button { color: red; }</style>;
				export function UserBadge({ user }: UserBadgeProps): JSX.Element @{
					const initials = user.name.slice(0, 2).toUpperCase();
					<>
						<style apply={theme} />
						<button title={user.name}>{initials}</button>
					</>
				}
			`,
		},
		{
			code: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element @{
					const initials = user.name.slice(0, 2).toUpperCase();
					@if (user) {
						<>
							<style>
								button { color: red; }
							</style>
							<button title={user.name}>{initials}</button>
						</>
					}
				}
			`,
		},
	],
	invalid: [
		{
			// A component always has an output, with or without a `renders` clause.
			code: `
				component Title(text: string) {
					<h2>{text}</h2>
				}
			`,
			output: `
				component Title(text: string) @{
					<h2>{text}</h2>
				}
			`,
			errors: [{ messageId: 'requireStatementContainerBody' }],
		},
		{
			code: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element {
					if (!user) {
						return <span class="muted">Signed out</span>;
					}

					const initials = user.name.slice(0, 2).toUpperCase();

					<button title={user.name}>{initials}</button>
				}
			`,
			output: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element @{
					if (!user) {
						return <span class="muted">Signed out</span>;
					}

					const initials = user.name.slice(0, 2).toUpperCase();

					<button title={user.name}>{initials}</button>
				}
			`,
			errors: [
				{
					messageId: 'requireStatementContainerBody',
				},
			],
		},
		{
			code: `
				const UserBadge = ({ user }: UserBadgeProps): JSX.Element => {
					const initials = user.name.slice(0, 2).toUpperCase();

					<button title={user.name}>{initials}</button>
				};
			`,
			output: `
				const UserBadge = ({ user }: UserBadgeProps): JSX.Element => @{
					const initials = user.name.slice(0, 2).toUpperCase();

					<button title={user.name}>{initials}</button>
				};
			`,
			errors: [
				{
					messageId: 'requireStatementContainerBody',
				},
			],
		},
		{
			// A fragment holding a <style> block and the output is template output.
			code: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element {
					const initials = user.name.slice(0, 2).toUpperCase();
					<>
						<style>
							button { color: red; }
						</style>
						<button title={user.name}>{initials}</button>
					</>
				}
			`,
			output: `
				export function UserBadge({ user }: UserBadgeProps): JSX.Element @{
					const initials = user.name.slice(0, 2).toUpperCase();
					<>
						<style>
							button { color: red; }
						</style>
						<button title={user.name}>{initials}</button>
					</>
				}
			`,
			errors: [
				{
					messageId: 'requireStatementContainerBody',
				},
			],
		},
		{
			// A lone <style> block is an output node like any other.
			code: `
				const theme = <style>button { color: red; }</style>;
				export function UserBadge({ user }: UserBadgeProps): JSX.Element {
					const initials = user.name.slice(0, 2).toUpperCase();
					<style apply={theme} />;
				}
			`,
			output: `
				const theme = <style>button { color: red; }</style>;
				export function UserBadge({ user }: UserBadgeProps): JSX.Element @{
					const initials = user.name.slice(0, 2).toUpperCase();
					<style apply={theme} />;
				}
			`,
			errors: [
				{
					messageId: 'requireStatementContainerBody',
				},
			],
		},
	],
});
