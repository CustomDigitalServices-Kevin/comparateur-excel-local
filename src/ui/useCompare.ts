import { useEffect, useRef, useState } from "react";
import CompareWorker from "../workers/compare.worker?worker&inline";
import { defaultOptions, type Options } from "../core/canonical";
import type { Side } from "../core/model";
import type {
  ExportTexts,
  Failure,
  Filter,
  PairingInfo,
  Report,
  Request,
  Response,
  SideInfo,
} from "../workers/protocol";
import { downloadBlob } from "./download";

type Body<T> = T extends { id: number } ? Omit<T, "id"> : never;

interface View {
  busy: boolean;
  old: SideInfo | null;
  new: SideInfo | null;
  pairing: PairingInfo | null;
  /** Positions of the key columns in `pairing.shared`. */
  keys: number[];
  options: Options;
  report: Report | null;
  error: Failure | null;
  /** Name of the last downloaded workbook. */
  saved: string | null;
  /** Texts cut in that workbook. */
  cut: string | null;
}

const initial: View = {
  busy: false,
  old: null,
  new: null,
  pairing: null,
  keys: [],
  options: defaultOptions,
  report: null,
  error: null,
  saved: null,
  cut: null,
};

function receive(view: View, data: Response): View {
  switch (data.type) {
    case "side": {
      const keys = data.pairing?.keys ?? [];
      return { ...view, [data.side]: data.info, pairing: data.pairing, keys, report: null };
    }
    case "report":
      return { ...view, report: data.report };
    case "page":
      return view.report ? { ...view, report: { ...view.report, page: data.page } } : view;
    case "download":
      return { ...view, saved: data.name, cut: data.cut };
    case "error":
      return { ...view, error: data.failure };
  }
}

/** Run one worker for the life of the component. */
function useWorker(receiveData: (data: Response) => void, fail: () => void) {
  const worker = useRef<Worker | null>(null);
  const handlers = useRef({ receiveData, fail });
  handlers.current = { receiveData, fail };

  useEffect(() => {
    const current = new CompareWorker();
    worker.current = current;
    const stop = (error: unknown) => {
      console.error(error);
      handlers.current.fail();
    };
    current.onerror = stop;
    current.onmessageerror = stop;
    current.onmessage = ({ data }: MessageEvent<Response>) => {
      handlers.current.receiveData(data);
    };
    return () => {
      worker.current = null;
      current.terminate();
    };
  }, []);

  return worker;
}

/** Numbers the requests, and starts the comparison as soon as both tables are ready. */
function useRequests() {
  const [view, update] = useState<View>(initial);
  const last = useRef(0);
  /** Reports and pages that precede this request describe a state that no longer exists. */
  const lastChange = useRef(0);
  const options = useRef(defaultOptions);

  function send(body: Body<Request>, change: Partial<View> = {}) {
    last.current++;
    if (body.type !== "page" && body.type !== "export") lastChange.current = last.current;
    if (body.type === "compare") options.current = body.options;
    worker.current?.postMessage({ ...body, id: last.current });
    update((old) => ({ ...old, busy: true, saved: null, cut: null, error: null, ...change }));
  }

  function onData(data: Response) {
    if (data.type === "download") downloadBlob(data.name, data.data);
    if (data.id < lastChange.current && data.type !== "side") return;
    const done = data.id === last.current;
    update((old) => ({ ...receive(old, data), busy: old.busy && !done }));
    if (data.type === "side" && done && data.pairing?.shared.length) {
      send({ type: "compare", keys: data.pairing.keys, options: options.current });
    }
  }

  const worker = useWorker(onData, () => {
    update((old) => ({ ...old, busy: false, error: { code: "worker", details: [] } }));
  });
  return { view, send };
}

export function useCompare() {
  const { view, send } = useRequests();
  const waiting = { report: null, pairing: null };
  return {
    ...view,
    open: (side: Side, file: File) => {
      send({ type: "open", side, file }, waiting);
    },
    configure: (side: Side, change: { sheet?: string; headerLine?: number }) => {
      send({ type: "configure", side, ...change }, waiting);
    },
    compare: (keys: number[], options: Options) => {
      send({ type: "compare", keys, options }, { keys, options });
    },
    turn: (filter: Filter, page: number) => {
      send({ type: "page", filter, page });
    },
    save: (texts: ExportTexts) => {
      send({ type: "export", texts });
    },
  };
}

export type Compare = ReturnType<typeof useCompare>;
