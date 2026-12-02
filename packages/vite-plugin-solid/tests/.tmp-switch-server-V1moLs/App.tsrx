export const queue = ['ready', 'loading'];

export function App() @{
	@switch (queue.shift()) {
		@case 'loading': {
			<p>Loading</p>
		}
		@case 'ready': {
			<p>Ready</p>
		}
		@default: {
			<p>Unknown</p>
		}
	}
}
