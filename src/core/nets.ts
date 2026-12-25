import { TouchNet, type ReaderWeights } from './net';
import reader from './weights/reader.json';
import examiner from './weights/examiner.json';

/** Drives repairs. */
export const READER = new TouchNet(reader as ReaderWeights);
/** Trained separately on other pages. Only marks the final exam. */
export const EXAMINER = new TouchNet(examiner as ReaderWeights);
