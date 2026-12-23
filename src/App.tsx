import "./index.css";
import { Suspense, use, useState } from "react";
import { Github } from "lucide-react";
import { Explorer, LoadError, loadSourceInfo } from "@/components/Explorer";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { OutLink } from "@/components/OutLink";
import { SourcePicker, switchSource } from "@/components/SourcePicker";
import { Button } from "@/components/ui/button";
import { focusResults } from "@/lib/announce";
import { resolveSource, type DataSource } from "@/lib/sources";
import { apiHost, approveApi, isApprovedApi } from "@/lib/sources/trust";
import { useUrlState } from "@/lib/url-state";

const REPOSITORY = "https://github.com/travispulley/starwars-explorer";

export function App() {
  const url = useUrlState();
  const source = resolveSource(url.api);
  // Re-render after the reader approves a source; the approval itself lives in `trust.ts`.
  const [, setApprovals] = useState(0);
  const approved = isApprovedApi(url.api);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-8 sm:px-6">
      {/* First in the tab order and shown only when focused: a way past the masthead and the type links. */}
      <a
        href="#main"
        onClick={event => {
          event.preventDefault();
          focusResults();
        }}
        className="sr-only rounded-md bg-crawl font-semibold text-primary-foreground focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10 focus:px-4 focus:py-2"
      >
        Skip to the records
      </a>
      <header className="mb-8 flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="text-4xl leading-none font-extrabold tracking-tight text-crawl sm:text-5xl">Star Wars Explorer</h1>
          <p className="mt-3 max-w-xl text-hologram">Every film and series, and the people, worlds, species and ships of a galaxy far, far away.</p>
        </div>
        <SourcePicker key={url.api ?? ""} api={url.api} />
      </header>

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {approved ? (
          <ErrorBoundary
            resetKey={source.id}
            fallback={(error, retry) => <LoadError source={source} what="this data source" error={error} retry={retry} usingBuiltIn={url.api === null} />}
          >
            <Suspense fallback={<LoadingSkeleton />}>
              <Explorer source={source} url={url} />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <section className="max-w-2xl rounded-lg border bg-card/90 p-6" aria-labelledby="confirm-source">
            <h2 id="confirm-source" className="text-lg font-semibold">
              Load data from {apiHost(url.api!)}?
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              This link asks the explorer to show records from <span className="break-all text-foreground">{url.api}</span>, not from its own dataset. What that address returns is
              not checked by this project.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  approveApi(url.api!);
                  setApprovals(n => n + 1);
                }}
              >
                Load data from {apiHost(url.api!)}
              </Button>
              <Button variant="outline" onClick={() => switchSource(null)}>
                Use the built-in dataset
              </Button>
            </div>
          </section>
        )}
      </main>

      <footer className="mt-12 border-t pt-6 text-sm text-muted-foreground">
        <ErrorBoundary resetKey={`${source.id}|${approved}`} fallback={() => null}>
          <Suspense fallback={null}>
            {approved && <SourceLine source={source} builtIn={url.api === null} />}
          </Suspense>
        </ErrorBoundary>
        <p className="mt-2 max-w-3xl">
          An unofficial fan project, not affiliated with or endorsed by Lucasfilm or Disney. Star Wars and its names are trademarks of Lucasfilm Ltd.
        </p>
        <OutLink href={REPOSITORY} className="mt-3 inline-flex items-center gap-1.5 underline underline-offset-4 hover:text-foreground">
          <Github className="size-3.5" aria-hidden="true" />
          Source code and dataset on GitHub
        </OutLink>
      </footer>
    </div>
  );
}

/** Says where the records on screen come from and under what terms. */
function SourceLine({ source, builtIn }: { source: DataSource; builtIn: boolean }) {
  const info = use(loadSourceInfo(source));
  return (
    <p className="max-w-3xl">
      Data: {info.description}.
      {builtIn && (
        <>
          {" "}
          Compiled from{" "}
          <OutLink href="https://www.wikidata.org/" className="underline underline-offset-4 hover:text-foreground">
            Wikidata
          </OutLink>{" "}
          (CC0) and the{" "}
          <OutLink href="https://github.com/Juriy/swapi" className="underline underline-offset-4 hover:text-foreground">
            SWAPI
          </OutLink>{" "}
          dataset (BSD).{" "}
          <OutLink href={`${REPOSITORY}/tree/master/data#readme`} className="underline underline-offset-4 hover:text-foreground">
            How it is built
          </OutLink>
          .
        </>
      )}
    </p>
  );
}

export default App;
