import { useMemo, useState } from "react";
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
} from "@xyflow/react";
import { Search, Users } from "lucide-react";
import "@xyflow/react/dist/style.css";

const NODE_GAP = 104;
const FILE_PAGE_SIZE = 12;
const MAX_DEVELOPER_NODES = 40;

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function DeveloperNode({ data, selected }) {
  return (
    <div
      title={`${data.name} · ${data.files} files · ${data.commits} commits · ${data.contributionPercentage}% repository contribution`}
      className={`w-[230px] rounded-xl border bg-card px-3 py-2.5 shadow-sm transition-all duration-150 ${
        selected || data.hovered ? "border-sky-400 ring-2 ring-sky-400/25" : data.searchMatch ? "border-amber-400 ring-2 ring-amber-400/20" : "border-sky-500/40 hover:border-sky-400/80"
      }`}
      style={{ opacity: data.dimmed ? 0.24 : 1 }}
    >
      <Handle type="source" position={Position.Right} className="!size-2 !border-0 !bg-sky-400" />
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-xs font-semibold text-sky-300">
          {initials(data.name)}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{data.name}</span>
      </div>
      <div className="mt-2 flex justify-between gap-2 text-[10px] text-muted-foreground">
        <span>{data.files} files · {data.commits} commits</span>
        <span className="tabular-nums">{data.contributionPercentage}%</span>
      </div>
    </div>
  );
}

function OwnershipFileNode({ data, selected }) {
  return (
    <div
      title={`${data.path} · ${data.contributors} contributors · Primary: ${data.primaryOwner || "None"} · HHI ${data.hhi}`}
      className={`w-[250px] rounded-xl border bg-card px-3 py-2.5 shadow-sm transition-all duration-150 ${
        selected || data.hovered ? "border-violet-400 ring-2 ring-violet-400/25" : data.searchMatch ? "border-amber-400 ring-2 ring-amber-400/20" : data.concentrated ? "border-amber-500/65 hover:border-amber-400" : "border-violet-500/40 hover:border-violet-400/80"
      }`}
      style={{ opacity: data.dimmed ? 0.24 : 1 }}
    >
      <Handle type="target" position={Position.Left} className="!size-2 !border-0 !bg-violet-400" />
      <div className="flex items-center gap-2">
        <span className={`size-2 shrink-0 rounded-full ${data.concentrated ? "bg-amber-400" : "bg-violet-400"}`} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={data.path}>{data.name}</span>
        {data.concentrated && <span className="text-[9px] font-medium text-amber-300">HIGH HHI</span>}
      </div>
      <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">{data.directory}</p>
      <p className="mt-2 text-[10px] text-muted-foreground">
        {data.contributors} contributors · primary {data.primaryOwner || "unassigned"}
      </p>
    </div>
  );
}

function ContributionEdge({ id, sourceX, sourceY, targetX, targetY, data, selected }) {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY });
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: selected ? "#38bdf8" : "#64748b",
          strokeWidth: selected ? Math.min(7, 1 + data.percentage / 15) : Math.min(6, 1 + data.percentage / 20),
          opacity: selected ? 0.95 : data.dimmed ? 0.1 : 0.58,
          transition: "stroke-width 150ms ease, opacity 150ms ease",
        }}
      />
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan pointer-events-none absolute rounded bg-background/90 px-1 text-[9px] text-muted-foreground"
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)` }}
        >
          {data.percentage}%
        </div>
      </EdgeLabelRenderer>
      <path d={path} fill="none" stroke="transparent" strokeWidth="16">
        <title>{data.developer} contributed {data.percentage}% ({data.changedLines} changed lines) to {data.path}</title>
      </path>
    </>
  );
}

const nodeTypes = { developer: DeveloperNode, ownershipFile: OwnershipFileNode };
const edgeTypes = { contribution: ContributionEdge };

function DeveloperRelationshipGraphContent({ report }) {
  const [selectedEntity, setSelectedEntity] = useState(null);
  const [search, setSearch] = useState("");
  const [developerFilter, setDeveloperFilter] = useState("");
  const [directoryFilter, setDirectoryFilter] = useState("");
  const [concentrationFilter, setConcentrationFilter] = useState("all");
  const [minimumContribution, setMinimumContribution] = useState(0);
  const [page, setPage] = useState(0);
  const [hoveredEdge, setHoveredEdge] = useState(null);
  const [hoveredEntity, setHoveredEntity] = useState(null);

  const contributorsById = useMemo(
    () => new Map(report.contributors.map((contributor) => [contributor.id, contributor])),
    [report.contributors],
  );
  const filesByPath = useMemo(
    () => new Map(report.files.map((file) => [file.path, file])),
    [report.files],
  );
  const directories = useMemo(
    () => [...new Set(report.files.filter((file) => file.totalChangedLines > 0).map((file) => file.directory))].sort(),
    [report.files],
  );

  const filteredFiles = useMemo(() => report.files.filter((file) => {
    if (file.totalChangedLines <= 0) return false;
    if (directoryFilter && file.directory !== directoryFilter) return false;
    if (developerFilter && !file.contributors.some((contributor) => contributor.id === developerFilter)) return false;
    if (concentrationFilter === "high" && file.hhi < 0.75) return false;
    if (concentrationFilter === "single" && file.meaningfulContributorCount !== 1) return false;
    if (concentrationFilter === "distributed" && file.hhi >= 0.5) return false;
    if (search) {
      const query = search.toLowerCase();
      const matchesPath = file.path.toLowerCase().includes(query);
      const matchesDeveloper = file.contributors.some((contributor) => contributor.name.toLowerCase().includes(query));
      if (!matchesPath && !matchesDeveloper) return false;
    }
    return file.contributors.some((contributor) => contributor.contributionPercentage >= minimumContribution);
  }), [report.files, directoryFilter, developerFilter, concentrationFilter, search, minimumContribution]);

  const focusedFiles = useMemo(() => {
    if (selectedEntity?.type === "developer") {
      return filteredFiles.filter((file) => file.contributors.some((contributor) => contributor.id === selectedEntity.id));
    }
    if (selectedEntity?.type === "file") {
      return filteredFiles.filter((file) => file.path === selectedEntity.id);
    }
    return filteredFiles;
  }, [filteredFiles, selectedEntity]);
  const pageCount = Math.max(1, Math.ceil(focusedFiles.length / FILE_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageFiles = focusedFiles.slice(currentPage * FILE_PAGE_SIZE, (currentPage + 1) * FILE_PAGE_SIZE);

  const visibleContributors = useMemo(() => {
    const ids = new Set(pageFiles.flatMap((file) =>
      file.contributors
        .filter((contributor) => contributor.contributionPercentage >= minimumContribution)
        .map((contributor) => contributor.id),
    ));
    if (developerFilter) ids.add(developerFilter);
    if (selectedEntity?.type === "developer") ids.add(selectedEntity.id);
    const matches = report.contributors.filter((contributor) => ids.has(contributor.id));
    if (matches.length <= MAX_DEVELOPER_NODES) return matches;
    const selected = matches.find((contributor) => contributor.id === selectedEntity?.id);
    const limited = matches.slice(0, MAX_DEVELOPER_NODES);
    if (selected && !limited.some((contributor) => contributor.id === selected.id)) {
      limited[MAX_DEVELOPER_NODES - 1] = selected;
    }
    return limited;
  }, [pageFiles, minimumContribution, developerFilter, selectedEntity, report.contributors]);

  const nodesAndEdges = useMemo(() => {
    const focusedEntity = selectedEntity || hoveredEntity;
    const connectedDeveloperIds = focusedEntity?.type === "file"
      ? new Set(filesByPath.get(focusedEntity.id)?.contributors.map((contributor) => contributor.id) || [])
      : new Set(focusedEntity?.type === "developer" ? [focusedEntity.id] : []);
    const connectedFilePaths = focusedEntity?.type === "developer"
      ? new Set(report.files
        .filter((file) => file.contributors.some((contributor) => contributor.id === focusedEntity.id))
        .map((file) => file.path))
      : new Set(focusedEntity?.type === "file" ? [focusedEntity.id] : []);
    const developerNodes = visibleContributors.map((contributor, index) => {
      const y = index * NODE_GAP;
      return {
        id: `developer:${contributor.id}`,
        type: "developer",
        position: { x: 0, y },
        data: {
          name: contributor.name,
          files: contributor.filesContributed,
          commits: contributor.commits,
          contributionPercentage: contributor.contributionPercentage,
          searchMatch: search && contributor.name.toLowerCase().includes(search.toLowerCase()),
          hovered: hoveredEntity?.type === "developer" && hoveredEntity.id === contributor.id,
          dimmed: Boolean(focusedEntity) && !connectedDeveloperIds.has(contributor.id),
        },
        selected: selectedEntity?.type === "developer" && selectedEntity.id === contributor.id,
      };
    });

    const grouped = new Map();
    pageFiles.forEach((file) => {
      if (!grouped.has(file.directory)) grouped.set(file.directory, []);
      grouped.get(file.directory).push(file);
    });
    const fileNodes = [];
    let fileIndex = 0;
    for (const [directory, files] of grouped) {
      files.forEach((file) => {
        fileNodes.push({
          id: `file:${file.path}`,
          type: "ownershipFile",
          position: { x: 420, y: fileIndex * NODE_GAP },
          data: {
            path: file.path,
            name: file.path.split(/[\\/]/).pop() || file.path,
            directory,
            contributors: file.meaningfulContributorCount,
            primaryOwner: file.sharedOwnership ? "Shared ownership" : file.primaryOwner?.name,
            hhi: file.hhi,
            concentrated: file.hhi >= 0.75 || file.meaningfulContributorCount === 1,
            searchMatch: search && file.path.toLowerCase().includes(search.toLowerCase()),
            hovered: hoveredEntity?.type === "file" && hoveredEntity.id === file.path,
            dimmed: Boolean(focusedEntity) && !connectedFilePaths.has(file.path),
          },
          selected: selectedEntity?.type === "file" && selectedEntity.id === file.path,
        });
        fileIndex += 1;
      });
    }

    const edges = [];
    const visibleContributorIds = new Set(visibleContributors.map((contributor) => contributor.id));
    for (const file of pageFiles) {
      for (const contribution of file.contributors) {
        if (contribution.contributionPercentage < minimumContribution) continue;
        if (!visibleContributorIds.has(contribution.id)) continue;
        const source = `developer:${contribution.id}`;
        const target = `file:${file.path}`;
        const active = focusedEntity?.type === "developer"
          ? focusedEntity.id === contribution.id
          : focusedEntity?.type === "file"
            ? focusedEntity.id === file.path
            : false;
        edges.push({
          id: `${source}->${target}`,
          source,
          target,
          type: "contribution",
          data: {
            percentage: contribution.contributionPercentage,
            changedLines: contribution.changedLines,
            developer: contribution.name,
            path: file.path,
            dimmed: Boolean(focusedEntity) && !active,
          },
          selected: active,
          animated: active,
        });
      }
    }
    return { nodes: [...developerNodes, ...fileNodes], edges };
  }, [visibleContributors, pageFiles, minimumContribution, selectedEntity, hoveredEntity, filesByPath, report.files, search]);

  const selectedDeveloper = selectedEntity?.type === "developer"
    ? contributorsById.get(selectedEntity.id)
    : null;
  const selectedFile = selectedEntity?.type === "file" ? filesByPath.get(selectedEntity.id) : null;
  const selectedDeveloperFiles = selectedDeveloper
    ? report.files.filter((file) => file.contributors.some((contributor) => contributor.id === selectedDeveloper.id))
      .map((file) => ({
        file,
        contribution: file.contributors.find((contributor) => contributor.id === selectedDeveloper.id),
      }))
      .sort((a, b) => b.contribution.changedLines - a.contribution.changedLines)
    : [];
  const activeHoveredEdge = hoveredEdge
    ? nodesAndEdges.edges.find((edge) => edge.id === hoveredEdge)
    : null;

  function handleNodeClick(_event, node) {
    const entity = node.type === "developer"
      ? { type: "developer", id: node.id.slice("developer:".length) }
      : { type: "file", id: node.id.slice("file:".length) };
    setPage(0);
    setSelectedEntity((current) => current?.type === entity.type && current.id === entity.id ? null : entity);
  }

  function getEntityFromNode(node) {
    return node.type === "developer"
      ? { type: "developer", id: node.id.slice("developer:".length) }
      : { type: "file", id: node.id.slice("file:".length) };
  }

  const totalRelationships = report.graph.links.length;
  const relationshipFiles = report.files.filter((file) => file.totalChangedLines > 0);
  const singleContributorFiles = relationshipFiles.filter((file) => file.meaningfulContributorCount === 1).length;
  const concentratedFiles = relationshipFiles.filter((file) => file.hhi >= 0.75).length;
  const matchingDeveloperIds = new Set(
    report.contributors
      .filter((contributor) => search && contributor.name.toLowerCase().includes(search.toLowerCase()))
      .map((contributor) => contributor.id),
  );
  const matchingPaths = new Set(
    report.files.filter((file) => search && file.path.toLowerCase().includes(search.toLowerCase())).map((file) => file.path),
  );

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><Users className="size-4 text-primary" /><h2 className="font-semibold">Developer-to-file relationship graph</h2></div>
          <p className="mt-1 text-xs text-muted-foreground">Contributors are on the left; files are grouped by directory on the right.</p>
        </div>
        {focusedFiles.length > FILE_PAGE_SIZE && (
          <div className="flex items-center gap-2 text-xs">
            <button type="button" className="rounded-md border px-2 py-1 disabled:opacity-40" onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={currentPage === 0}>Previous</button>
            <span className="tabular-nums">Page {currentPage + 1} of {pageCount}</span>
            <button type="button" className="rounded-md border px-2 py-1 disabled:opacity-40" onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))} disabled={currentPage >= pageCount - 1}>Next</button>
          </div>
        )}
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {[
          ["Developers", report.contributors.length],
          ["Files", relationshipFiles.length],
          ["Relationships", totalRelationships],
          ["Single-contributor", singleContributorFiles],
          ["High concentration", concentratedFiles],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border bg-background/60 px-3 py-2">
            <p className="text-[10px] text-muted-foreground">{label}</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-44 flex-1 text-xs text-muted-foreground">
          Search developers or full file path
          <span className="mt-1 flex items-center gap-2 rounded-lg border bg-background px-2.5">
            <Search className="size-3.5" />
            <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} className="min-w-0 flex-1 bg-transparent py-2 text-sm text-foreground outline-none" placeholder="Search..." />
          </span>
        </label>
        <label className="text-xs text-muted-foreground">Developer
          <select value={developerFilter} onChange={(event) => { setDeveloperFilter(event.target.value); setPage(0); }} className="mt-1 block max-w-48 rounded-lg border bg-background px-2.5 py-2 text-sm text-foreground">
            <option value="">All developers</option>
            {report.contributors.map((contributor) => <option key={contributor.id} value={contributor.id}>{contributor.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">Directory
          <select value={directoryFilter} onChange={(event) => { setDirectoryFilter(event.target.value); setPage(0); }} className="mt-1 block max-w-48 rounded-lg border bg-background px-2.5 py-2 text-sm text-foreground">
            <option value="">All directories</option>
            {directories.map((directory) => <option key={directory} value={directory}>{directory}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">Ownership
          <select value={concentrationFilter} onChange={(event) => { setConcentrationFilter(event.target.value); setPage(0); }} className="mt-1 block rounded-lg border bg-background px-2.5 py-2 text-sm text-foreground">
            <option value="all">All</option><option value="high">High HHI (≥ 0.75)</option><option value="single">Single contributor</option><option value="distributed">Distributed (HHI &lt; 0.5)</option>
          </select>
        </label>
        <label className="text-xs text-muted-foreground">Minimum file contribution: {minimumContribution}%
          <input type="range" min="0" max="50" step="1" value={minimumContribution} onChange={(event) => setMinimumContribution(Number(event.target.value))} className="mt-2 block w-36 accent-primary" />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y py-2 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-sky-400" /> Developer node</span>
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-violet-400" /> File node</span>
        <span>Thicker edge = larger contribution share; edge labels show share</span>
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm border border-amber-500 bg-amber-500/20" /> HHI ≥ 0.75 or one meaningful contributor</span>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="relative h-[620px] min-w-0 overflow-hidden rounded-xl border bg-background/50">
          {nodesAndEdges.nodes.length ? (
            <ReactFlowProvider>
              <ReactFlow
                nodes={nodesAndEdges.nodes}
                edges={nodesAndEdges.edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onNodeClick={handleNodeClick}
                onNodeMouseEnter={(_event, node) => setHoveredEntity(getEntityFromNode(node))}
                onNodeMouseLeave={() => setHoveredEntity(null)}
                onEdgeMouseEnter={(_event, edge) => setHoveredEdge(edge.id)}
                onEdgeMouseLeave={() => setHoveredEdge(null)}
                fitView
                fitViewOptions={{ padding: 0.18, maxZoom: 1 }}
                minZoom={0.12}
                maxZoom={1.8}
                nodesDraggable={false}
                nodesConnectable={false}
                elementsSelectable
                proOptions={{ hideAttribution: true }}
              >
                <Background color="#64748b" gap={24} size={1} />
                <Controls showInteractive={false} />
                <MiniMap
                  pannable
                  zoomable
                  nodeColor={(node) => node.type === "developer" ? "#38bdf8" : node.data.concentrated ? "#f59e0b" : "#a78bfa"}
                  maskColor="rgba(2, 6, 23, 0.65)"
                  className="!bg-card"
                />
              </ReactFlow>
              {activeHoveredEdge && (
                <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[min(90%,420px)] rounded-lg border bg-popover/95 px-3 py-2 text-xs shadow-lg">
                  <p className="font-medium">{activeHoveredEdge.data.developer} → {activeHoveredEdge.data.path.split(/[\\/]/).pop()}</p>
                  <p className="mt-1 text-muted-foreground">{activeHoveredEdge.data.percentage}% contribution · {activeHoveredEdge.data.changedLines} changed lines</p>
                </div>
              )}
              {(matchingDeveloperIds.size > 0 || matchingPaths.size > 0) && (
                <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-md border bg-popover/90 px-2 py-1 text-[10px] text-muted-foreground">
                  Search matches highlighted: {matchingDeveloperIds.size + matchingPaths.size}
                </div>
              )}
            </ReactFlowProvider>
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
              No developer-file relationships match the current filters.
            </div>
          )}
        </div>

        <aside className="min-h-52 rounded-xl border bg-background/50 p-4" aria-label="Relationship details">
          {!selectedDeveloper && !selectedFile ? (
            <div className="flex h-full min-h-40 flex-col justify-center">
              <p className="text-sm font-medium">Relationship details</p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">Select a developer or file node to inspect contribution relationships and ownership.</p>
            </div>
          ) : selectedDeveloper ? (
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-sky-300">Selected developer</p>
              <h3 className="mt-1 break-words text-base font-semibold">{selectedDeveloper.name}</h3>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-muted/50 p-2"><span className="text-muted-foreground">Files</span><p className="mt-1 font-semibold">{selectedDeveloper.filesContributed}</p></div>
                <div className="rounded-lg bg-muted/50 p-2"><span className="text-muted-foreground">Commits</span><p className="mt-1 font-semibold">{selectedDeveloper.commits}</p></div>
                <div className="rounded-lg bg-muted/50 p-2"><span className="text-muted-foreground">Changed lines</span><p className="mt-1 font-semibold">{selectedDeveloper.changedLines}</p></div>
                <div className="rounded-lg bg-muted/50 p-2"><span className="text-muted-foreground">Repo share</span><p className="mt-1 font-semibold">{selectedDeveloper.contributionPercentage}%</p></div>
              </div>
              <h4 className="mt-4 text-xs font-semibold">Top files</h4>
              <ul className="mt-2 max-h-60 space-y-1 overflow-auto">
                {selectedDeveloperFiles.slice(0, 10).map(({ file, contribution }) => (
                  <li key={file.path}>
                    <button type="button" title={file.path} onClick={() => setSelectedEntity({ type: "file", id: file.path })} className="w-full rounded-md px-2 py-1.5 text-left hover:bg-muted">
                      <span className="block truncate font-mono text-[10px]">{file.path}</span>
                      <span className="text-[10px] text-muted-foreground">{contribution.contributionPercentage}% of file · {file.primaryOwner?.id === selectedDeveloper.id ? "Primary contributor" : `${contribution.changedLines} changed lines`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-violet-300">Selected file</p>
              <h3 className="mt-1 break-all font-mono text-xs font-semibold">{selectedFile.path}</h3>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-muted/50 p-2"><span className="text-muted-foreground">Contributors</span><p className="mt-1 font-semibold">{selectedFile.contributorCount}</p></div>
                <div className="rounded-lg bg-muted/50 p-2"><span className="text-muted-foreground">HHI</span><p className="mt-1 font-semibold">{selectedFile.hhi}</p></div>
                <div className="rounded-lg bg-muted/50 p-2"><span className="text-muted-foreground">Effective</span><p className="mt-1 font-semibold">{selectedFile.effectiveContributors}</p></div>
                <div className="rounded-lg bg-muted/50 p-2"><span className="text-muted-foreground">Primary</span><p className="mt-1 truncate font-semibold">{selectedFile.sharedOwnership ? "Shared" : selectedFile.primaryOwner?.name || "None"}</p></div>
              </div>
              <p className={`mt-3 rounded-lg px-2.5 py-2 text-xs ${selectedFile.hhi >= 0.75 ? "bg-amber-500/10 text-amber-300" : "bg-muted/50 text-muted-foreground"}`}>
                {selectedFile.hhi >= 0.75 ? "Highly concentrated ownership" : "Ownership distribution"} · top two contributors {selectedFile.topTwoPercentage}%
              </p>
              <h4 className="mt-4 text-xs font-semibold">Contributor distribution</h4>
              <ul className="mt-2 max-h-60 space-y-2 overflow-auto">
                {selectedFile.contributors.map((contributor) => (
                  <li key={contributor.id}>
                    <button type="button" onClick={() => setSelectedEntity({ type: "developer", id: contributor.id })} className="w-full text-left">
                      <div className="mb-1 flex justify-between gap-2 text-[10px]"><span className="truncate">{contributor.name}</span><span>{contributor.contributionPercentage}%</span></div>
                      <div className="h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-violet-400" style={{ width: `${contributor.contributionPercentage}%` }} /></div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      <p className="text-[10px] text-muted-foreground">
        Showing files {focusedFiles.length ? currentPage * FILE_PAGE_SIZE + 1 : 0}–{Math.min((currentPage + 1) * FILE_PAGE_SIZE, focusedFiles.length)} of {focusedFiles.length} matching files. Selecting a node highlights its direct contribution relationships.
        {visibleContributors.length === MAX_DEVELOPER_NODES && " This graph slice is capped at 40 developer nodes; use developer and contribution filters to focus it further."}
      </p>
    </section>
  );
}

export default function DeveloperRelationshipGraph({ report }) {
  if (!report?.graph?.nodes?.length || !report.graph.links?.length) {
    return (
      <section className="rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Developer-to-file relationship graph</h2>
        <p className="mt-2 text-sm text-muted-foreground">No measurable developer-file relationships are available for this period.</p>
      </section>
    );
  }
  return <DeveloperRelationshipGraphContent report={report} />;
}
