# Working on LedgerCheck

## Efficient iteration

- Inspect the files relevant to the change first. Exclude `.venv`, `records`, `backups`, and generated caches from routine repository searches.
- Run the focused test file during iteration, for example `node --test tests/monthly_totals.test.cjs`.
- Run the complete available test suites once before submitting. Use `node --test tests/*.cjs` and, when Python tests are present, `python -m unittest discover -s tests`.
- Re-run broader suites when shared behavior changes or focused tests reveal a dependency. Summarize results and retain relevant failure output.
