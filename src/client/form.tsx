import { type FormEvent, type ReactNode, useId, useState } from 'react';

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <p className="quiet">{hint}</p>}
    </div>
  );
}

/** Runs one request at a time and keeps what went wrong, to show next to the button. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<unknown>) {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export const Problem = ({ error }: { error: string | null }) =>
  error && (
    <p className="problem" role="alert">
      {error}
    </p>
  );

export function Form({
  onSubmit,
  onChange,
  submit,
  done,
  children,
}: {
  onSubmit: () => Promise<unknown>;
  onChange?: () => void;
  submit: string;
  /** Said under the button, where nothing else on the page shows that it worked. */
  done?: string;
  children: ReactNode;
}) {
  const { busy, error, run } = useAction();
  const send = (event: FormEvent) => {
    event.preventDefault();
    void run(onSubmit);
  };
  return (
    <form className="form" onSubmit={send} onChange={onChange}>
      {children}
      <Problem error={error} />
      <button type="submit" className="button" disabled={busy}>
        {busy ? 'Saving' : submit}
      </button>
      {done && <p role="status">{done}</p>}
    </form>
  );
}

/** Asks once more before doing something that cannot be taken back. */
export function ConfirmButton({
  label,
  question,
  confirm,
  onConfirm,
}: {
  label: string;
  question: string;
  confirm: string;
  onConfirm: () => Promise<unknown>;
}) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  if (!asking) {
    return (
      <button type="button" className="button plain" onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className="confirm">
      <p>{question}</p>
      <Problem error={error} />
      <div className="buttons">
        <button
          type="button"
          className="button danger"
          disabled={busy}
          onClick={() => run(onConfirm)}
        >
          {confirm}
        </button>
        <button type="button" className="button plain" onClick={() => setAsking(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
