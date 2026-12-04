export function reset() {}
function fail(): string {
	throw new Error('boom');
}
function Card(outer: any) @{
	function Card(inner: any) @{
		<div>
			<b class="in">{inner.children}</b>
			@try {
				<span>{fail()}</span>
			} @pending {
				<i />
			} @catch (error) {
				<u>{outer.children}</u>
			}
		</div>
	}
	<section>
		<Card>
			<i>{'inner'}</i>
		</Card>
	</section>
}
export function HSame2() @{
	<Card children="outer" />
}
function Wrapped(props: any) @{
	<div>
		@try {
			<span>{fail()}</span>
		} @pending {
			<i />
		} @catch (error) {
			const set = (value: any) => {
				(props.children as any) = value;
				props.children! = value;
			};
			<p>{props.children}{typeof set}</p>
		}
	</div>
}
export function HWrapped() @{
	<Wrapped>
		<em>{'kid'}</em>
	</Wrapped>
}
