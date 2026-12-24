export interface ProgressSaver {
  /** Sets the tasks the server has. Nothing can be toggled before this, or a save would wipe them. */
  load(tasks: string[]): void;
  /** Flips one task and saves. Returns the new set, or null when progress hasn't loaded. */
  toggle(taskId: string): ReadonlySet<string> | null;
}

/**
 * Keeps ticked tasks in step with the server. Saves run one at a time and always send the
 * newest set, so quick taps can't arrive out of order; a failed save puts back the last saved set.
 */
export function createProgressSaver(
  save: (tasks: string[]) => Promise<void>,
  onChange: (tasks: ReadonlySet<string>) => void,
  onError: (error: unknown) => void
): ProgressSaver {
  let saved: ReadonlySet<string> | null = null;
  let current: ReadonlySet<string> = new Set();
  let saving = false;

  const show = (tasks: ReadonlySet<string>) => {
    current = tasks;
    onChange(tasks);
  };

  const flush = async () => {
    if (saving) return;
    saving = true;
    try {
      while (current !== saved) {
        const sending = current;
        await save([...sending]);
        saved = sending;
      }
    } catch (error) {
      if (saved) show(saved);
      onError(error);
    } finally {
      saving = false;
    }
  };

  return {
    load(tasks) {
      saved = new Set(tasks);
      show(saved);
    },
    toggle(taskId) {
      if (!saved) return null;
      const next = new Set(current);
      if (!next.delete(taskId)) next.add(taskId);
      show(next);
      void flush();
      return next;
    },
  };
}
