import { contextOptions, cwdDisabled } from './config.js';
import { projectIdleContext } from './idle-context.js';

export default function contextManagement(pi) {
  let lastWarning;
  pi.on('context', (event, ctx) => {
    let idle;
    try {
      idle = contextOptions(pi.getSettings().contextManagement).idle;
      lastWarning = undefined;
    } catch (error) {
      if (lastWarning !== error.message) {
        lastWarning = error.message;
        const warning = `pi-context: ${error.message}; keeping full history`;
        if (ctx.hasUI) ctx.ui.notify(warning, 'warning');
        else console.warn(warning);
      }
      return;
    }
    if (!idle.enabled || cwdDisabled(idle.disableForCwd, ctx.cwd)) return;
    const messages = projectIdleContext(event.messages, ctx.sessionManager, idle);
    if (messages !== event.messages) return { messages };
  });
}
