"""Run isolated Rails processes with one remote WebDriver server per worker."""
import json
import os
import signal
import statistics
import subprocess
import time
from pathlib import Path
from urllib.request import urlopen

import psutil

ROOT = Path(__file__).resolve().parent
OUT = Path("results")
OUT.mkdir(exist_ok=True)


def sample(servers):
    rss = 0
    for server in servers:
        if server.poll() is not None:
            raise RuntimeError("WebDriver server died")
        root = psutil.Process(server.pid)
        for child in [root, *root.children(recursive=True)]:
            try:
                rss += child.memory_info().rss
            except psutil.NoSuchProcess:
                pass
    return round(rss / 2**20, 1)


def records(path):
    return [json.loads(line) for line in path.read_text().splitlines(keepends=True)
            if line.startswith("{") and line.endswith("\n")]


def run(engine, count, batch, repeats, tag):
    name = f"{tag}-{engine}-{count}"
    servers, workers, paths = [], [], []
    deadline = time.monotonic() + (650 if tag == "soak" else 180)
    try:
        for i in range(count):
            port = 5100 + i
            url = f"http://127.0.0.1:{port}"
            args = ([os.environ["BLOOD_BIN"], "serve", "--webdriver", "--port", str(port)]
                    if engine == "blood" else ["chromedriver", f"--port={port}"])
            with (OUT / f"{name}-{i}.server").open("w") as log:
                servers.append(subprocess.Popen(args, stdout=log, stderr=subprocess.STDOUT,
                                                start_new_session=True))
            for _ in range(100):
                try:
                    with urlopen(url + "/status", timeout=1) as response:
                        if json.load(response)["value"]["ready"]:
                            break
                except OSError:
                    pass
                time.sleep(.05)
            else:
                raise RuntimeError("No WebDriver listener")
            path = OUT / f"{name}-{i}.log"
            paths.append(path)
            env = dict(os.environ, ENGINE=engine, WD_URL=url, BATCH=str(batch), REPEATS=str(repeats))
            with path.open("w") as log:
                workers.append(subprocess.Popen(["bundle", "exec", "ruby", str(ROOT / "worker.rb")],
                    env=env, stdin=subprocess.PIPE, stdout=log, stderr=subprocess.STDOUT,
                    start_new_session=True))

        def check():
            if time.monotonic() > deadline:
                raise TimeoutError(name)
            for w, path in zip(workers, paths):
                if w.poll() not in (None, 0):
                    raise RuntimeError(path.read_text()[-2000:])

        while not all(any(r.get("ready") for r in records(p)) for p in paths):
            check()
            time.sleep(.1)
        peak = sample(servers)
        start = time.monotonic()
        for w in workers:
            w.stdin.write(b"go\n")
            w.stdin.close()
        with (OUT / f"{name}.csv").open("w") as out:
            print("seconds,completed,rss_mib", file=out)
            while True:
                check()
                completed = sum(max(r.get("completed", 0) for r in records(p)) for p in paths)
                elapsed = time.monotonic() - start
                if completed == count * repeats * batch:
                    break
                rss = sample(servers)
                peak = max(peak, rss)
                print(round(elapsed, 3), completed, rss, sep=",", file=out)
                time.sleep(.1)
        for w in workers:
            w.wait(timeout=40)
        check()
        rows = [records(p) for p in paths]
        if not all(rs[-1].get("isolated") for rs in rows):
            raise RuntimeError("Missing isolation result")
        timings = [r["seconds"] / batch for rs in rows for r in rs if "seconds" in r]
        result = dict(case=name, completed=completed, median_ms=round(statistics.median(timings)*1000, 2),
                      per_second=round(completed/elapsed, 2), peak_mib=peak, isolated=True)
        print(json.dumps(result), flush=True)
        (OUT / f"{name}.json").write_text(json.dumps(result))
    finally:
        for process in workers + servers:
            try:
                os.killpg(process.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        for process in workers + servers:
            process.wait(timeout=10)


if __name__ == "__main__":
    failures = []
    cases = [(e, 1, 10, 5, "reference") for e in ("chrome", "blood")]
    cases += [(e, n, 3, 1, "scale") for n in (1, 4, 8, 16) for e in ("blood", "chrome")]
    cases.append(("blood", 1, 10, 100, "soak"))
    if os.getenv("SUITE") == "soak":
        cases = cases[-1:]
    elif os.getenv("SUITE") == "compare":
        cases = cases[:-1]
    for case in cases:
        try:
            run(*case)
        except Exception as error:
            print(case, error, flush=True)
            failures.append(case)
    if failures:
        raise SystemExit(str(failures))
