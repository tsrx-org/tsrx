export function reset() {}
function boom(): string {
	throw new Error('boom');
}
function UnderInner(props: any) @{
	<div class="ui">
		@try {
			<b>{boom()}</b>
		} @pending {
			<i />
		} @catch (outerError) {
			@try {
				<b>{boom()}</b>
			} @pending {
				<i />
			} @catch (_) {
				<p>{props.children}</p>
			}
		}
	</div>
}
export function HUnderInner() @{
	<UnderInner>
		<u>{'kid'}</u>
	</UnderInner>
}
function Same(outer: any) @{
	const initial = outer.children;
	<div class="sd">
		@try {
			<b>{initial}{boom()}</b>
		} @pending {
			<i />
		} @catch (error) {
			function Same(inner: any) @{
				<section>
					<b>{inner.children}</b>
					<u>{outer.children}</u>
				</section>
			}
			<Same>
				<i>{'inner'}</i>
			</Same>
		}
	</div>
}
export function HSameDirect() @{
	<Same children="outer" />
}
