// Sort operations yielded during animation
export type SortEvent =
  | { type: 'compare'; posA: number; posB: number }   // highlight + audio at these positions
  | { type: 'swap'; posA: number; posB: number };      // swap elements at these positions

// All generators work directly on the array, yielding events for the animator.

export async function* mergeSort<T>(
  arr: T[],
  cmp: (a: T, b: T) => number,
): AsyncGenerator<SortEvent> {
  yield* mergeSortRange(arr, cmp, 0, arr.length);
}

async function* mergeSortRange<T>(
  arr: T[],
  cmp: (a: T, b: T) => number,
  lo: number,
  hi: number,
): AsyncGenerator<SortEvent> {
  if (hi - lo <= 1) return;
  const mid = (lo + hi) >> 1;
  yield* mergeSortRange(arr, cmp, lo, mid);
  yield* mergeSortRange(arr, cmp, mid, hi);
  // In-place merge using rotation: merge arr[lo..mid) and arr[mid..hi)
  let left = lo;
  let right = mid;
  while (left < right && right < hi) {
    yield { type: 'compare', posA: left, posB: right };
    if (cmp(arr[left], arr[right]) <= 0) {
      left++;
    } else {
      // Rotate arr[left..right] so arr[right] moves to arr[left]
      const val = arr[right];
      for (let k = right; k > left; k--) {
        yield { type: 'swap', posA: k - 1, posB: k };
        arr[k] = arr[k - 1];
      }
      arr[left] = val;
      left++;
      right++;
    }
  }
}

export async function* binaryInsertionSort<T>(
  arr: T[],
  cmp: (a: T, b: T) => number,
): AsyncGenerator<SortEvent> {
  for (let i = 1; i < arr.length; i++) {
    // Binary search for insertion position
    let lo = 0, hi = i;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      yield { type: 'compare', posA: i, posB: mid };
      if (cmp(arr[i], arr[mid]) < 0) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    // Shift elements right via swaps
    for (let j = i; j > lo; j--) {
      yield { type: 'swap', posA: j - 1, posB: j };
      [arr[j], arr[j - 1]] = [arr[j - 1], arr[j]];
    }
  }
}

export async function* selectionSort<T>(
  arr: T[],
  cmp: (a: T, b: T) => number,
): AsyncGenerator<SortEvent> {
  for (let i = 0; i < arr.length - 1; i++) {
    let minIdx = i;
    for (let j = i + 1; j < arr.length; j++) {
      yield { type: 'compare', posA: minIdx, posB: j };
      if (cmp(arr[j], arr[minIdx]) < 0) {
        minIdx = j;
      }
    }
    if (minIdx !== i) {
      yield { type: 'swap', posA: i, posB: minIdx };
      [arr[i], arr[minIdx]] = [arr[minIdx], arr[i]];
    }
  }
}
