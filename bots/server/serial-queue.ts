export function createSerialQueue() {
  let tail = Promise.resolve();
  return function serialized<T>(work: () => Promise<T>) {
    const result = tail.then(work);
    tail = result.then(() => undefined, () => undefined);
    return result;
  };
}

export function createKeyedSerialQueue<Key>() {
  const queues = new Map<Key, ReturnType<typeof createSerialQueue>>();
  return (key: Key) => {
    let queue = queues.get(key);
    if (!queue) {
      queue = createSerialQueue();
      queues.set(key, queue);
    }
    return queue;
  };
}
