export const EXIT_WINDOW_MS = 2000;

export function androidRootBackAction(url: string): 'home' | 'exit' | undefined {
  switch (url.split(/[?#]/, 1)[0]) {
    case '/groups':
    case '/activities':
    case '/connections':
    case '/settings':
      return 'home';
    case '/home':
    case '/welcome':
      return 'exit';
    default:
      return undefined;
  }
}

export function isExitConfirmed(deadline: number | undefined, now: number): boolean {
  return deadline !== undefined && now < deadline;
}
