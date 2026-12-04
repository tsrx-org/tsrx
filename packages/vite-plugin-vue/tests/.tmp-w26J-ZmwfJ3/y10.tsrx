import { ref } from 'vue';

export const n = ref(1);
export function reset() {}
function boom(): string {
	throw new Error('boom');
}
// 1: a keyed row binds `props`
function RowCard(props: any) @{
	<ul>
		@for (const { id, details: props } of props.rows; key id) {
			<li>
				@try {
					<b>{boom()}</b>
				} @pending {
					<i />
				} @catch (e) {
					<span class="r1">{props.children}</span>
				}
			</li>
		}
	</ul>
}
export function H1Row() @{
	<RowCard rows={[{ id: 1, details: { children: 'row' } }]} children="outer" />
}
// 2: a helper reads two components' children
function Outer(props: any) @{
	function Inner(p: any) @{
		@try {
			<b>{boom()}</b>
		} @pending {
			<i />
		} @catch (e) {
			<span class="r2">
				{p.children}
				{props.children}
			</span>
		}
	}
	<section>
		<Inner children="inner" />
	</section>
}
export function H2Two() @{
	<Outer children="outer" />
}
// 3: a local helper inside a local helper
function makeCard() {
	function Card(props: any) @{
		<article>
			@try {
				<b>{boom()}</b>
			} @pending {
				<i />
			} @catch (e) {
				function Inner(p: any) @{
					@try {
						<b>{boom()}</b>
					} @pending {
						<i />
					} @catch (innerError) {
						<b class="r3i">{p.children}</b>
					}
				}
				<section class="r3">
					{props.children}
					<Inner children="inner" />
				</section>
			}
		</article>
	}
	return Card;
}
const LocalCard = makeCard();
export function H3Local() @{
	<LocalCard children="outer" />
}
// 4: an alias and a member read
function Alias(props: any) @{
	const { children: kids } = props;
	@try {
		<b>{boom()}</b>
	} @pending {
		<i />
	} @catch (e) {
		<section class="r4">
			<i class="alias">{kids}</i>
			<b class="member">{props.children}</b>
		</section>
	}
}
export function H4Alias() @{
	<Alias>
		<u>{'kid'}</u>
	</Alias>
}
// 5: a pending @catch inside a pending @catch
function Nested(props: any) @{
	<div class="r5">
		@try {
			<b>{boom()}</b>
		} @pending {
			<i />
		} @catch (outerError) {
			@try {
				<b>{boom()}</b>
			} @pending {
				<i />
			} @catch (innerError) {
				<p>{props.children}</p>
			}
		}
	</div>
}
export function H5Nested() @{
	<Nested>
		<u>{'kid'}</u>
	</Nested>
}
// 8: a catch parameter named `_`
function Under() @{
	<div class="r8">
		@try {
			<b>{boom()}</b>
		} @pending {
			<i />
		} @catch (_) {
			<p>{(_ as Error).message}</p>
		}
	</div>
}
export function H8Under() @{ <Under /> }
// 10: only a shadowed read
function Shadow(props: any) @{
	<section class="r10">
		@try {
			<b>{boom()}</b>
		} @pending {
			<i />
		} @catch (e) {
			const read = (props: any) => props.children;
			<p>
				{props.label}
				{read({ children: 'local' })}
			</p>
		}
	</section>
}
export function H10Shadow() @{
	<Shadow label="L" children="attribute" />
}
