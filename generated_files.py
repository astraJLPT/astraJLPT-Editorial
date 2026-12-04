"""Write generated files in place so they keep their filesystem permissions."""

import os


def _write_contents(stream, payload):
    if stream.write(payload) != len(payload):
        raise OSError(f"Short write to {stream.name}")
    stream.flush()
    stream.truncate()
    os.fsync(stream.fileno())


def write_changed_files(outputs):
    """Keep originals on disk until the batch commits or rolls back."""
    journals = {}
    originals = {}
    written = []
    recovery_errors = {}
    try:
        for path, payload in outputs.items():
            # Exclusive creation keeps another generator out of an active batch.
            journal = path.with_name(f".{path.name}.recovery")
            if journal.exists():
                raise FileExistsError(f"Active or unfinished generation for {path}: {journal}")
            try:
                original = path.read_bytes()
            except FileNotFoundError:
                original = None
            if original == payload:
                continue
            journal.mkdir(mode=0o700)
            journals[path] = journal
            if original is not None:
                with (journal / "original").open("xb") as backup:
                    _write_contents(backup, original)
            originals[path] = original

        for path, original in originals.items():
            with path.open("xb" if original is None else "r+b") as stream:
                if original is not None:
                    if stream.read() != original:
                        raise OSError(f"File changed during generation: {path}")
                    stream.seek(0)
                written.append(path)
                _write_contents(stream, outputs[path])
    except (OSError, KeyboardInterrupt) as failure:
        for path in reversed(written):
            original = originals[path]
            try:
                if original is None:
                    path.unlink(missing_ok=True)
                elif path.read_bytes() != original:
                    with path.open("r+b") as stream:
                        _write_contents(stream, original)
            except (OSError, KeyboardInterrupt) as error:
                recovery_errors[path] = error
        if recovery_errors:
            details = []
            for path, error in recovery_errors.items():
                action = (f"restore from {journals[path] / 'original'}" if originals[path] is not None
                          else "remove the newly created file")
                details.append(f"{path}: {action} ({error})")
            raise OSError(f"{failure}\nIncomplete rollback:\n" + "\n".join(details)) from failure
        raise
    finally:
        for path, journal in journals.items():
            if path not in recovery_errors:
                (journal / "original").unlink(missing_ok=True)
                journal.rmdir()
    return written
