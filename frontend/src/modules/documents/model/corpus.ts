export type DocumentItem = {
  number: string;
  title: string;
  text: string;
};

export type CorpusDocument = {
  ref: string;
  docId: string;
  title: string;
  version: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  supersedes: string | null;
  fileName: string;
  items: DocumentItem[];
};

export type DocumentStatus = "effective" | "superseded" | "future";

const documentFiles = import.meta.glob<string>("../../../../../corpus/official/*.md", {
  query: "?raw",
  import: "default",
});

const frontmatterPattern = /^---\n([\s\S]*?)\n---\n/;
const itemPattern = /^## ([0-9]+\.[0-9]+)[ \t]+(.+?)[ \t]*$/gm;
const documentPriority = ["regulamento", "taxas", "kyc", "faq"];

function compareDocumentOrder(first: CorpusDocument, second: CorpusDocument): number {
  const firstIndex = documentPriority.indexOf(first.docId);
  const secondIndex = documentPriority.indexOf(second.docId);
  const firstPriority = firstIndex === -1 ? Number.MAX_SAFE_INTEGER : firstIndex;
  const secondPriority = secondIndex === -1 ? Number.MAX_SAFE_INTEGER : secondIndex;

  return (
    firstPriority - secondPriority ||
    first.title.localeCompare(second.title, "pt-BR") ||
    first.effectiveFrom.localeCompare(second.effectiveFrom) ||
    first.ref.localeCompare(second.ref)
  );
}

function readField(frontmatter: string, name: string): string {
  const line = frontmatter.split("\n").find((part) => part.startsWith(`${name}: `));

  if (!line) {
    throw new Error(`Campo ${name} ausente no documento.`);
  }

  const value = line.slice(name.length + 2).trim();
  return value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function readDate(frontmatter: string, name: string): string | null {
  const value = readField(frontmatter, name);

  if (value === "null") {
    return null;
  }

  if (!isValidIsoDate(value)) {
    throw new Error(`Data ${name} inválida no documento.`);
  }

  return value;
}

function parseDocument(fileName: string, rawContent: string): CorpusDocument {
  const content = rawContent.replace(/\r\n/g, "\n");
  const frontmatter = frontmatterPattern.exec(content);

  if (!frontmatter) {
    throw new Error(`Metadados ausentes em ${fileName}.`);
  }

  const metadata = frontmatter[1];
  const body = content.slice(frontmatter[0].length);
  const headings = [...body.matchAll(itemPattern)];
  const items = headings.map((heading, index) => ({
    number: heading[1]!,
    title: heading[2]!,
    text: body.slice(heading.index + heading[0].length, headings[index + 1]?.index).trim(),
  }));

  const docId = readField(metadata!, "doc_id");
  const version = readField(metadata!, "version");
  const effectiveFrom = readDate(metadata!, "effective_from");

  if (!effectiveFrom || items.length === 0) {
    throw new Error(`Documento inválido em ${fileName}.`);
  }

  const effectiveUntil = readDate(metadata!, "effective_until");
  const supersedes = readField(metadata!, "supersedes");

  return {
    ref: `${docId}@${version}`,
    docId,
    title: readField(metadata!, "title"),
    version,
    effectiveFrom,
    effectiveUntil,
    supersedes: supersedes === "null" ? null : supersedes,
    fileName,
    items,
  };
}

export function getTodayIsoDate(): string {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

let documentsPromise: Promise<CorpusDocument[]> | undefined;

export function loadDocuments(): Promise<CorpusDocument[]> {
  if (Object.keys(documentFiles).length === 0) {
    throw new Error("Nenhum documento oficial encontrado.");
  }

  documentsPromise ??= Promise.all(
    Object.entries(documentFiles)
      .sort(([first], [second]) => first.localeCompare(second))
      .map(async ([path, load]) => {
        const fileName = path.split("/").at(-1) ?? path;
        return parseDocument(fileName, await load());
      }),
  ).catch((error: unknown) => {
    documentsPromise = undefined;
    throw error;
  });

  return documentsPromise;
}

export function getDocumentStatus(document: CorpusDocument, referenceDate: string): DocumentStatus {
  if (!isValidIsoDate(referenceDate)) {
    throw new Error("Data de referência inválida.");
  }

  if (referenceDate < document.effectiveFrom) {
    return "future";
  }

  if (document.effectiveUntil && referenceDate > document.effectiveUntil) {
    return "superseded";
  }

  return "effective";
}

export async function getDocumentsForDate(referenceDate: string): Promise<{
  effective: CorpusDocument[];
  other: CorpusDocument[];
}> {
  if (!isValidIsoDate(referenceDate)) {
    throw new Error("Data de referência inválida.");
  }

  const documents = await loadDocuments();

  return {
    effective: documents
      .filter((document) => getDocumentStatus(document, referenceDate) === "effective")
      .sort(compareDocumentOrder),
    other: documents
      .filter((document) => getDocumentStatus(document, referenceDate) !== "effective")
      .sort((first, second) => {
        const firstIsFuture = getDocumentStatus(first, referenceDate) === "future";
        const secondIsFuture = getDocumentStatus(second, referenceDate) === "future";

        return (
          Number(secondIsFuture) - Number(firstIsFuture) || compareDocumentOrder(first, second)
        );
      }),
  };
}

export async function getDocument(ref: string): Promise<CorpusDocument | undefined> {
  const documents = await loadDocuments();
  return documents.find((document) => document.ref === ref);
}
