/** One photograph, as it arrives from the browser. */
export interface SourceImage {
  name: string;
  type: string;
  bytes: Uint8Array;
}

export interface ParsedImage {
  /** The text, in reading order, as one block to quote from. */
  text: string;
  /** How many layout blocks it came from. Used to tell "nothing" from "a little". */
  blocks: number;
}

export interface VisionClient {
  parse(image: SourceImage, signal?: AbortSignal): Promise<ParsedImage>;
}
