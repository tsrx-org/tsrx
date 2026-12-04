export function reset() {}
function boom(): string {
	throw new Error('boom');
}
function PlainTone(props: any) @{
	<div class="pt">
		@try {
			<p>{boom()}</p>
		} @catch (e) {
			<p class="caught">{props.label + '|' + props['data-tone']}</p>
		}
	</div>
}
export function HPlainTone() @{ <PlainTone label="L" data-tone="warm" /> }
