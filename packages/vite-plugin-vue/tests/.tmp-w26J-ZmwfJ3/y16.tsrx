import { useAttrs } from 'vue';

export function reset() {}
function CardBefore(props: { name: string }) @{
	<section>
		@try {
			const tone = String(useAttrs().tone ?? 'none');
			<h2>{props.name + ' ' + tone}</h2>
		} @catch (error) {
			<p>{'failed'}</p>
		}
	</section>
}
function CardAfter(props: { name: string }) @{
	const attrs = useAttrs();
	<section>
		@try {
			const tone = String(attrs.tone ?? 'none');
			<h2>{props.name + ' ' + tone}</h2>
		} @catch (error) {
			<p>{'failed'}</p>
		}
	</section>
}
export function HBefore() @{ <CardBefore name="Ann" tone="warm" /> }
export function HAfter() @{ <CardAfter name="Ann" tone="warm" /> }
