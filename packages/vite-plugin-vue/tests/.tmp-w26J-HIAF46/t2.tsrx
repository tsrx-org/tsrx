import { createVaporSSRApp, ref } from 'vue';

// In its own file: vue-jsx-vapor caches the component proxies it makes with
// the instance of the first app that renders them (see
// try-inline-hydration.test.tsrx).

export const broken = ref(false);
export function reset(m?: string) { broken.value = m === 'fail' || (m === 'cfail' && typeof document !== 'undefined'); }

function Thrower() @{
	if (broken.value) throw new Error('child');
	<em class="kid">{'kid'}</em>
}

// The `@if` branch has a statement, so it renders through `TsrxScope`, whose
// setup runs it.
export function HScopeBody() @{
	<div>
		@try {
			<div class="body">
				@if (true) {
					if (broken.value) throw new Error('scope');
					const label = 'L';
					<p>{label}</p>
				}
				{'text'}
			</div>
		} @catch (err, reset) {
			<b
				class="caught"
				onClick={() => {
					broken.value = false;
					reset();
				}}
			>
				{String(err)}
			</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

export function HChildBody() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
				{'text'}
			</div>
		} @catch (err, reset) {
			<b
				class="caught"
				onClick={() => {
					broken.value = false;
					reset();
				}}
			>
				{String(err)}
			</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

export function HFragmentBody() @{
	<div>
		@try {
			<>
				<p class="body">{'text'}</p>
				<Thrower />
			</>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

export function HRootScopeBody() @{
	@try {
		<section class="body">
			@if (true) {
				if (broken.value) throw new Error('root');
				const label = 'R';
				<p>{label}</p>
			}
		</section>
	} @catch (err) {
		<b class="caught">{String(err)}</b>
	}
}

