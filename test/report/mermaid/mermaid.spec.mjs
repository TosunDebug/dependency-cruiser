import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deepEqual } from "node:assert/strict";
import mermaidReporterPlugin from "dependency-cruiser/mermaid-reporter-plugin";
import { createRequireJSON } from "../../backwards.utl.mjs";
import mermaid from "#report/mermaid.mjs";

const requireJSON = createRequireJSON(import.meta.url);
const __dirname = fileURLToPath(new URL(".", import.meta.url));
const mockPath = join(__dirname, "__mocks__");

const same = (pName, pOptions, pMermaidModule = mermaid) => {
  const definition = requireJSON(`./__mocks__/${pName}.json`);
  const expected = readFileSync(
    join(
      mockPath,
      `${pName}${(pOptions || {}).minify === false ? ".mmd" : ".min.mmd"}`,
    ),
    "utf8",
  );
  const output = pMermaidModule(definition, pOptions).output;
  deepEqual(output, expected);
};

describe("[I] report/mermaid", () => {
  it("renders a mermaid - render directories", () => {
    same("dependency-cruiser-2019-01-14", { minify: false });
    same("dependency-cruiser-2019-01-14", { minify: true });
  });
  it("renders a mermaid - modules in the root don't come in a cluster", () =>
    same("clusterless", { minify: false }));
  it("renders a mermaid - unresolvable in a sub folder (either existing or not) get labeled as unresolvable", () =>
    same("es6-unresolvable-deps", { minify: false }));
  it("renders a mermaid - matchesDoNotFollow NOT rendered as folders", () =>
    same("do-not-follow-deps", { minify: false }));
  it("renders a mermaid - renders orphan module", () =>
    same("orphan-deps", { minify: false }));
  it("renders a mermaid - rendered strings that mermaid cannot parse are escaped.", () =>
    same("contains-strings-to-be-escaped", { minify: false }));
  it("renders a mermaid - rendered strings that replaced from unknown figures.", () =>
    same("unknown-deps", { minify: false }));
  it("renders a mermaid - renders focused elements with highlights - unminified", () => {
    same("with-focus", { minify: false });
  });
  it("renders a mermaid - renders focused elements with highlights - no options passed", () => {
    // eslint-disable-next-line no-undefined
    same("with-focus", undefined);
  });
  it("renders a mermaid - renders focused elements with highlights - minified", () => {
    same("with-focus", { minify: true });
  });
  it("renders collapsed nodes correctly", () => {
    same("collapsed", { minify: true });
  });
});

describe("[I] configs/plugins/mermaid-reporter-plugin", () => {
  it("still renders mermaid with the mermaid reporter as a 'plugin'", () => {
    same(
      "dependency-cruiser-2019-01-14",
      { minify: false },
      mermaidReporterPlugin,
    );
    same(
      "dependency-cruiser-2019-01-14",
      { minify: true },
      mermaidReporterPlugin,
    );
  });
});

function assertReadableGraph(pOutput, pLabels, pDependencies) {
  const lNodes = new Map(
    [...pOutput.matchAll(/^\s*(?:subgraph )?(\w+)\["([^"]*)"\]$/gm)].map(
      ([, pId, pLabel]) => [pLabel, pId],
    ),
  );
  const lEdges = [...pOutput.matchAll(/^(\w+)-->(\w+)$/gm)].map(
    ([, pFrom, pTo]) => [pFrom, pTo],
  );

  deepEqual([...lNodes.keys()].sort(), [...pLabels].sort());
  deepEqual(
    new Set(lNodes.values()).size,
    lNodes.size,
    "distinct module and directory paths must have distinct node identifiers",
  );
  deepEqual(
    lEdges,
    pDependencies.map(([pFrom, pTo]) => [lNodes.get(pFrom), lNodes.get(pTo)]),
  );
  return lNodes;
}

describe("[I] report/mermaid readable node identity", () => {
  it("keeps colliding module names and their dependency distinct", () => {
    const lResult = {
      modules: [
        { source: "foo-bar.js", dependencies: [{ resolved: "foo_bar.js" }] },
        { source: "foo_bar.js", dependencies: [] },
      ],
    };

    assertReadableGraph(
      mermaid(lResult, { minify: false }).output,
      ["foo-bar.js", "foo_bar.js"],
      [["foo-bar.js", "foo_bar.js"]],
    );
  });

  it("keeps colliding directories and their modules distinct", () => {
    const lResult = {
      modules: [
        {
          source: "dir.one/a-b.js",
          dependencies: [{ resolved: "dir_one/a_b.js" }],
        },
        { source: "dir_one/a_b.js", dependencies: [] },
      ],
    };

    assertReadableGraph(
      mermaid(lResult, { minify: false }).output,
      ["dir.one", "a-b.js", "dir_one", "a_b.js"],
      [["a-b.js", "a_b.js"]],
    );
  });

  it("avoids natural suffixes and reuses IDs for repeated dependency targets", () => {
    const lResult = {
      modules: [
        { source: "foo_bar.js_1", dependencies: [] },
        {
          source: "foo-bar.js",
          dependencies: [
            { resolved: "foo_bar.js" },
            { resolved: "foo.bar.js" },
          ],
        },
        {
          source: "foo_bar.js",
          dependencies: [{ resolved: "foo_bar.js_1" }],
        },
        {
          source: "foo.bar.js",
          dependencies: [{ resolved: "foo_bar.js_1" }],
        },
      ],
    };

    assertReadableGraph(
      mermaid(lResult, { minify: false }).output,
      ["foo_bar.js_1", "foo-bar.js", "foo_bar.js", "foo.bar.js"],
      [
        ["foo-bar.js", "foo_bar.js"],
        ["foo-bar.js", "foo.bar.js"],
        ["foo_bar.js", "foo_bar.js_1"],
        ["foo.bar.js", "foo_bar.js_1"],
      ],
    );
  });

  it("keeps directory and module IDs distinct while preserving focus highlights", () => {
    const lResult = {
      modules: [
        {
          source: "folder-name/entry.js",
          dependencies: [{ resolved: "folder_name" }],
          matchesFocus: true,
        },
        { source: "folder_name", dependencies: [] },
      ],
    };
    const lOutput = mermaid(lResult, { minify: false }).output;
    const lNodes = assertReadableGraph(
      lOutput,
      ["folder-name", "entry.js", "folder_name"],
      [["entry.js", "folder_name"]],
    );

    deepEqual(lOutput.match(/^style .+$/gm), [
      "style " + lNodes.get("entry.js") + " fill:lime,color:black",
    ]);
  });

  it("keeps readable allocation local to each report and minified output unchanged", () => {
    const lResult = {
      modules: [
        { source: "foo-bar.js", dependencies: [{ resolved: "foo_bar.js" }] },
        { source: "foo_bar.js", dependencies: [] },
      ],
    };
    const lFirstOutput = mermaid(lResult, { minify: false }).output;

    deepEqual(mermaid(lResult, { minify: false }).output, lFirstOutput);
    deepEqual(
      mermaid(lResult, { minify: true }).output,
      'flowchart LR\n\n0["foo-bar.js"]\n1["foo_bar.js"]\n0-->1\n',
    );
  });
});
