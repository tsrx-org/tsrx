import { createComponent, renderToString } from '@solidjs/web';
export const render = (App) => renderToString(() => createComponent(App, {}));