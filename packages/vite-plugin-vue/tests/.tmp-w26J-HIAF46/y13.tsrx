export function reset() {}
function boom(): string {
	throw new Error('boom');
}
// destructuring writes
function Writes(props: any) @{
	<div class="w">
		@try {
			<b>{boom()}</b>
		} @pending {
			<i />
		} @catch (e) {
			const assign = (next: any) => {
				[props.children] = next;
				({ a: props.children } = next);
				for (props.children of next) {
				}
			};
			<p>{props.children}{String(typeof assign)}</p>
		}
	</div>
}
export function HWrites() @{
	<Writes>
		<u>{'kid'}</u>
	</Writes>
}
// same-name nested components
function Card(outer: any) @{
	function Card(inner: any) @{
		@try {
			<b>{boom()}</b>
		} @pending {
			<i />
		} @catch (e) {
			<p class="same">
				{outer.children}
				{inner.children}
			</p>
		}
	}
	<section>
		<Card children="inner" />
	</section>
}
export function HSame() @{
	<Card children="outer" />
}
// $ and __proto__
function Odd() @{
	const $ = 'dollar';
	const __proto__ = { title: 'proto' };
	<div class="odd">
		@try {
			<b>{boom()}</b>
		} @pending {
			<i />
		} @catch (e) {
			<p>{$}{__proto__.title}</p>
		}
	</div>
}
export function HOdd() @{ <Odd /> }
