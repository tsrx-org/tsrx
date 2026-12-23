import { COMPONENT_TARGETS } from './demo-targets.ts';

export type DemoSnippet = {
	value: string;
	label: string;
	source: string;
	/** Text of `source` to replace for a target that doesn't compile `component`. */
	functions?: [component: string, replacement: string][];
	targets?: string[];
};

function get_function_source({ source, functions = [] }: DemoSnippet): string {
	return functions.reduce((text, [component, fn]) => text.replace(component, () => fn), source);
}

/** The snippet as the target can compile it: with `component`, or with functions. */
export function get_snippet_source(snippet: DemoSnippet, target: string): string {
	return COMPONENT_TARGETS.includes(target) ? snippet.source : get_function_source(snippet);
}

/** Whether `source` is the snippet in either form, so nobody has edited it. */
export function is_snippet_source(snippet: DemoSnippet, source: string): boolean {
	return source === snippet.source || source === get_function_source(snippet);
}

export const DEMO_SNIPPETS: DemoSnippet[] = [
	{
		value: 'feature-card',
		label: 'Feature card',
		targets: ['hono', 'hono-dom', 'octane', 'react', 'preact', 'ripple', 'solid', 'vue'],
		functions: [
			[
				'export component FeatureCard(title: string, items: string[], ready: boolean) @{',
				`export function FeatureCard({
  title,
  items,
  ready,
}: {
  title: string;
  items: string[];
  ready: boolean;
}) @{`,
			],
		],
		source: `export component FeatureCard(title: string, items: string[], ready: boolean) @{
  <>
    <section class="feature-card">
      <h2>{title}</h2>

      @if (ready) {
        <ul>
          @for (const item of items; index index) {
            <li>{item}</li>
          }
        </ul>
      } @else {
        <p>Loading output...</p>
      }
    </section>

    <style>
      .feature-card {
        padding: 1rem;
        border: 1px solid rgba(90, 108, 255, 0.2);
        background: rgba(255, 255, 255, 0.78);
      }

      .feature-card h2 {
        margin: 0 0 0.75rem;
        font-size: 1.15rem;
      }

      .feature-card ul {
        margin: 0;
        padding-left: 1.1rem;
      }
    </style>
  </>
}`,
	},
	{
		value: 'components',
		label: 'Components + style',
		functions: [
			[
				'export component Button(label: string, onClick: () => void) @{',
				`export function Button({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) @{`,
			],
		],
		source: `export component Button(label: string, onClick: () => void) @{
  <>
    <button class="btn" {onClick}>{label}</button>

    <style>
      .btn {
        padding: 0.5rem 1rem;
        border-radius: 4px;
      }
    </style>
  </>
}`,
	},
	{
		value: 'component-declarations',
		label: 'Component declarations',
		targets: COMPONENT_TARGETS,
		source: `component MenuItem(label: string, hint?: string) @{
  <li>
    <strong>{label}</strong>
    @if (hint) {
      <small>{hint}</small>
    }
  </li>
}

export component AccountMenu(name: string, links: string[] = [], 'aria-label' as label?: string) @{
  <nav aria-label={label}>
    <ul>
      @for (const link of links) {
        <MenuItem label={link} />
      }
      <MenuItem label="Sign out" hint={name} />
    </ul>
  </nav>
}`,
	},
	{
		value: 'conditional-rendering',
		label: 'Conditional rendering',
		targets: ['hono', 'hono-dom', 'octane', 'react', 'preact', 'ripple', 'solid', 'vue'],
		functions: [
			[
				`component StatusBadge(status: 'active' | 'idle' | 'offline') @{`,
				`function StatusBadge({ status }: { status: 'active' | 'idle' | 'offline' }) @{`,
			],
		],
		source: `component StatusBadge(status: 'active' | 'idle' | 'offline') @{
  @if (status === 'active') {
    <span class="badge active">Online</span>
  } @else if (status === 'idle') {
    <span class="badge idle">Away</span>
  } @else {
    <span class="badge">Offline</span>
  }
}`,
	},
	{
		value: 'list-rendering',
		label: 'List rendering',
		targets: ['hono', 'hono-dom', 'octane', 'react', 'preact', 'ripple', 'solid', 'vue'],
		functions: [
			[
				'component TodoList(items: { text: string }[]) @{',
				'function TodoList({ items }: { items: { text: string }[] }) @{',
			],
		],
		source: `component TodoList(items: { text: string }[]) @{
  <ul>
    @for (const item of items; index i) {
      <li>{i + 1}. {item.text}</li>
    }
  </ul>
}`,
	},
	{
		value: 'switch-statements',
		label: 'Switch statements',
		targets: ['hono', 'hono-dom', 'octane', 'react', 'preact', 'ripple', 'solid', 'vue'],
		functions: [
			[
				'component StatusMessage(status: string) @{',
				'function StatusMessage({ status }: { status: string }) @{',
			],
		],
		source: `component StatusMessage(status: string) @{
  @switch (status) {
    @case 'loading': {
      <p>Loading...</p>
    }
    @case 'success': {
      <p class="success">Done!</p>
    }
    @default: {
      <p>Unknown status.</p>
    }
  }
}`,
	},
	{
		value: 'error-boundary',
		label: 'Error boundary',
		targets: ['hono', 'hono-dom', 'octane', 'react', 'preact', 'ripple', 'solid', 'vue'],
		functions: [
			[
				'component SafeProfile(userId: string) @{',
				'function SafeProfile({ userId }: { userId: string }) @{',
			],
		],
		source: `component SafeProfile(userId: string) @{
  @try {
    <UserProfile id={userId} />
  } @catch (error) {
    <div class="error">
      <p>Something went wrong.</p>
    </div>
  }
}`,
	},
	{
		value: 'async-boundary',
		label: 'Async boundary',
		targets: ['hono', 'octane', 'react', 'preact', 'ripple', 'solid', 'vue'],
		functions: [['export component App() @{', 'export function App() @{']],
		source: `import { AsyncProfile } from './profile.tsrx';

export component App() @{
  @try {
    <AsyncProfile />
  } @pending {
    <p class="pending">Loading profile...</p>
  }
}`,
	},
	{
		value: 'async-boundary-error',
		label: 'Async + Error boundary',
		targets: ['hono', 'octane', 'react', 'preact', 'ripple', 'solid', 'vue'],
		functions: [['export component App() @{', 'export function App() @{']],
		source: `import { AsyncProfile } from './profile.tsrx';

export component App() @{
  @try {
    <AsyncProfile />
  } @pending {
    <p class="pending">Loading profile...</p>
  } @catch (error) {
    <p class="error">{(error as Error).message}</p>
  }
}`,
	},
	{
		value: 'scoped-styles',
		label: 'Scoped styles',
		functions: [['component Card() @{', 'function Card() @{']],
		source: `component Card() @{
  <>
    <div class="card">
      <h2>Scoped title</h2>
      <p>Styles here do not leak out.</p>
    </div>

    <style>
      .card {
        padding: 1.5rem;
        border: 1px solid #ddd;
      }

      h2 {
        color: #333;
      }
    </style>
  </>
}`,
	},
	{
		value: 'themes-apply',
		label: 'Themes with apply',
		// Octane and Ripple pin an older @tsrx/core without `$class`/`apply`.
		targets: ['hono', 'hono-dom', 'react', 'preact', 'solid', 'vue'],
		functions: [['export component Panel() @{', 'export function Panel() @{']],
		source: `export const theme = <style>
  div {
    color: green;
  }

  .dark {
    color: purple;
  }
</style>;

export component Panel() @{
  <>
    <style apply={theme}>
      /* Scope A; also stamps theme.$class on every element of A. */
      div {
        color: black;
      }
    </style>

    <span class={theme.dark}>Purple</span>
    <div>Black: the local rule beats the theme's green.</div>

    @{
      <>
        <style>
          /* Scope B, nested inside A. */
          div {
            font-weight: bold;
          }
        </style>
        <div>Black and bold: A, B, and the theme all reach here.</div>
      </>
    }
  </>
}`,
	},
	{
		value: 'themes-class',
		label: 'Theme opt-in with $class',
		// Octane and Ripple pin an older @tsrx/core without `$class`/`apply`.
		targets: ['hono', 'hono-dom', 'react', 'preact', 'solid', 'vue'],
		functions: [
			[
				'component Card(parentClass: string) @{',
				'function Card({ parentClass }: { parentClass: string }) @{',
			],
			['export component App() @{', 'export function App() @{'],
		],
		source: `component Card(parentClass: string) @{
  <>
    <style>
      .local {
        padding: 0;
      }
    </style>
    <article class={\`local \${parentClass}\`}>
      <h2 class={parentClass}>Title</h2>
    </article>
  </>
}

export component App() @{
  // Reading theme.$class makes the block a theme: div { ... } is kept.
  const theme = <style>
    div {
      color: blue;
    }

    .card {
      color: red;
    }
  </style>;

  <>
    <Card parentClass={theme.$class} />
    <div class={theme.$class}>Blue: opted in</div>
    <div class={theme.card}>Red: theme.card</div>
    <p>Untouched</p>
  </>
}`,
	},
	{
		value: 'hono-server-starter',
		label: 'Hono server starter',
		targets: ['hono'],
		functions: [
			['component Page(name: string) @{', 'function Page({ name }: { name: string }) @{'],
		],
		source: `import { Hono } from 'hono';

component Page(name: string) @{
  <main>
    <h1>Hello, {name}!</h1>
    <p>This page is rendered by Hono on the server.</p>
  </main>
}

const app = new Hono();
app.get('/', (c) => c.html(<Page name={c.req.query('name') ?? 'TSRX'} />));
export default app;`,
	},
	{
		value: 'hono-dom-starter',
		label: 'Hono DOM state + refs',
		targets: ['hono-dom'],
		functions: [['export component Counter() @{', 'export function Counter() @{']],
		source: `import { useRef, useState } from 'hono/jsx';

export component Counter() @{
  const [count, setCount] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  <section>
    <button onClick={() => setCount((value) => value + 1)}>Count: {count}</button>
    <input ref={input} placeholder="Focus me" />
    <button onClick={() => input.current?.focus()}>Focus input</button>
  </section>
}`,
	},
	{
		value: 'hono-keyed-list',
		label: 'Hono keyed list + empty state',
		targets: ['hono', 'hono-dom'],
		functions: [
			[
				'export component TodoList(items: Todo[]) @{',
				'export function TodoList({ items }: { items: Todo[] }) @{',
			],
		],
		source: `type Todo = { id: string; title: string; done: boolean };

export component TodoList(items: Todo[]) @{
  <ul>
    @for (const item of items; index i; key item.id) {
      const status = item.done ? 'Done' : 'To do';
      <li>{i + 1}. {item.title} — {status}</li>
    } @empty {
      <li>No todos yet.</li>
    }
  </ul>
}`,
	},
	{
		value: 'hono-dynamic-tags',
		label: 'Hono dynamic tags',
		targets: ['hono', 'hono-dom'],
		functions: [
			[
				`export component Panel(title: string, tag: 'section' | 'article' = 'section') @{`,
				`export function Panel({
  tag = 'section',
  title,
}: {
  tag?: 'section' | 'article';
  title: string;
}) @{`,
			],
		],
		source: `export component Panel(title: string, tag: 'section' | 'article' = 'section') @{
  <{tag} class="panel">
    <h2>{title}</h2>
    <p>The element follows the tag prop.</p>
  </{tag}>
}`,
	},
	{
		value: 'hono-server-streaming',
		label: 'Hono server async + streaming',
		targets: ['hono'],
		functions: [
			[
				`// A \`component\` can't be async, so this one is a function.
async function Profile() @{`,
				'async function Profile() @{',
			],
			['component Page() @{', 'function Page() @{'],
		],
		source: `import { Hono } from 'hono';
import { renderToReadableStream } from 'hono/jsx/streaming';

// A \`component\` can't be async, so this one is a function.
async function Profile() @{
  const profile = await Promise.resolve({ name: 'Ada' });
  <p>Hello, {profile.name}!</p>
}

component Page() @{
  @try {
    <Profile />
  } @pending {
    <p>Loading profile...</p>
  } @catch (error) {
    <p role="alert">{(error as Error).message}</p>
  }
}

const app = new Hono();
app.get('/', (c) => c.body(renderToReadableStream(<Page />), {
  headers: { 'Content-Type': 'text/html; charset=UTF-8' },
}));
export default app;`,
	},
	{
		value: 'hono-dom-suspense',
		label: 'Hono DOM use + async boundary',
		targets: ['hono-dom'],
		functions: [
			['component Profile() @{', 'function Profile() @{'],
			['export component App() @{', 'export function App() @{'],
		],
		source: `import { use } from 'hono/jsx';

// Keep the promise stable across renders. DOM components stay synchronous.
const profilePromise = Promise.resolve({ name: 'Ada' });

component Profile() @{
  const profile = use(profilePromise);
  <p>Hello, {profile.name}!</p>
}

export component App() @{
  @try {
    <Profile />
  } @pending {
    <p>Loading profile...</p>
  } @catch (error) {
    <p role="alert">{(error as Error).message}</p>
  }
}`,
	},
	{
		value: 'hono-dom-context',
		label: 'Hono DOM context',
		targets: ['hono-dom'],
		functions: [
			['component ThemeLabel() @{', 'function ThemeLabel() @{'],
			['export component App() @{', 'export function App() @{'],
		],
		source: `import { createContext, useContext } from 'hono/jsx/dom';

const Theme = createContext('light');

component ThemeLabel() @{
  const theme = useContext(Theme);
  <p class={theme}>Current theme: {theme}</p>
}

export component App() @{
  <Theme.Provider value="dark">
    <ThemeLabel />
  </Theme.Provider>
}`,
	},
	{
		value: 'octane-starter',
		label: 'Octane starter',
		targets: ['octane'],
		// Octane doesn't compile `component` yet, so this one is a function.
		source: `import { useEffect, useState } from 'octane';

function App() @{
  const [count, setCount] = useState(0);

  useEffect(() => {
    document.title = \`Count: \${count}\`;
  });

  <main>
    <h1>Hello from TSRX + Octane</h1>
    <button onClick={() => setCount(count + 1)}>Count: {count}</button>
  </main>
}

export default App;`,
	},
	{
		value: 'vue-starter',
		label: 'Vue starter',
		targets: ['vue'],
		functions: [['component App() @{', 'function App() @{']],
		source: `import { ref } from 'vue';

component App() @{
  const count = ref(0);

  <main>
    <h1>Hello from TSRX Vue</h1>
    <p>This is a minimal Vue-compatible TSRX snippet.</p>
    <button onClick={() => count.value++}>Count: {count.value}</button>
  </main>
}

export default App;`,
	},
];
