import { TestScheduler } from 'rxjs/testing';
import { coalesce } from './coalesce.js';
import type { LiveEvent } from './live-event.js';

const check = (monitorId: string, changed = false): LiveEvent => ({
  type: 'check',
  monitorId,
  name: monitorId,
  status: 'UP',
  ...(changed && { previousStatus: 'DOWN' }),
});

describe('coalesce', () => {
  const scheduler = () => new TestScheduler((actual, expected) => expect(actual).toEqual(expected));

  it('sends the first check at once and the last one at the end of the window', () => {
    scheduler().run(({ cold, expectObservable }) => {
      const source = cold('a b c 1497ms d', {
        a: check('a'),
        b: check('b'),
        c: check('c'),
        d: check('d'),
      });
      // a goes out at 0; b and c fall in its window, so only c (the latest) goes out when it
      // closes at 1000. That starts a new window, so d (at 1500) waits for its end at 2000.
      expectObservable(coalesce(source, 1000)).toBe('a 999ms c 999ms d', {
        a: check('a'),
        c: check('c'),
        d: check('d'),
      });
    });
  });

  it('never holds back or drops a status change', () => {
    scheduler().run(({ cold, expectObservable }) => {
      const source = cold('a x y', { a: check('a'), x: check('x', true), y: check('y', true) });
      expectObservable(coalesce(source, 1000)).toBe('a x y', {
        a: check('a'),
        x: check('x', true),
        y: check('y', true),
      });
    });
  });
});
