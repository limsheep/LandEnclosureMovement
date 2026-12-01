/**
 * 进程内异步互斥锁。
 *
 * 同一运动层的 finish 串行执行，模拟 PRD 7.4.9 的“按数据库提交顺序裁决”。
 * 生产环境应换成数据库行锁 / 串行化事务；进程内锁无法跨实例。
 */

const queues = new Map();

export function withLock(key, task) {
  const previous = queues.get(key) ?? Promise.resolve();
  const result = previous.then(task, task);
  const tail = result.then(() => undefined, () => undefined);
  queues.set(key, tail);
  return result.finally(() => {
    if (queues.get(key) === tail) {
      queues.delete(key);
    }
  });
}
