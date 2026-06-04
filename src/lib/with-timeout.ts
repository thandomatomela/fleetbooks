// Reject a promise that takes longer than `ms` ms with a clear error.
// Used to keep wedged supabase-js calls from hanging the UI forever — without
// this, a stuck auth-refresh lock makes mutations appear to "save" indefinitely.
export function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}
