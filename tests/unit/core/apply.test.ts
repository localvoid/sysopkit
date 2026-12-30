import { describe, expect, test } from 'bun:test';
import { MockReporter } from '@sysopkit/test-utils';
import { apply, ApplyError, context } from 'sysopkit';
import { LocalConnector } from 'sysopkit/connector/local';
import { start } from 'sysopkit/start';

// start() reports failures via its result instead of throwing, which would
// silently swallow assertion errors raised inside the callback. Rethrow so
// a failed expect inside fails the test instead of passing vacuously.
async function startOrThrow(fn: () => Promise<void>): Promise<void> {
  const result = await start(fn, { reporter: new MockReporter() });
  if (!result.success) {
    throw result.error;
  }
}

describe('apply()', () => {
  test('throws ApplyError on single connection failure', async () => {
    await startOrThrow(async () => {
      await using conn = new LocalConnector();

      try {
        await apply('test', conn, async () => {
          throw new Error('connection failed');
        });
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(ApplyError);
        const err = e as ApplyError;
        expect(err.results).toHaveLength(1);
        expect(err.results[0].success).toBe(false);
        expect(err.results[0].conn.name).toBe('local');
      }
    });
  });

  test('throws ApplyError when failures exceed threshold', async () => {
    await startOrThrow(async () => {
      await using host1 = new LocalConnector({ name: 'host1' });
      await using host2 = new LocalConnector({ name: 'host2' });
      await using host3 = new LocalConnector({ name: 'host3' });

      try {
        await apply(
          'test',
          [host1, host2, host3],
          async () => {
            if (context().conn!.name !== 'host1') {
              throw new Error('fail');
            }
          },
          { maxFailPercent: 0 },
        );
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(ApplyError);
        const err = e as ApplyError;
        expect(err.results.length).toBeGreaterThanOrEqual(1);
      }
    });
  });

  test('returns results when failures within threshold', async () => {
    await startOrThrow(async () => {
      await using host1 = new LocalConnector({ name: 'host1' });
      await using host2 = new LocalConnector({ name: 'host2' });
      await using host3 = new LocalConnector({ name: 'host3' });

      const results = await apply(
        'test',
        [host1, host2, host3],
        async () => {
          if (context().conn!.name === 'host2') {
            throw new Error('fail on host2');
          }
        },
        { maxFailPercent: 50 },
      );

      expect(results).toHaveLength(3);
      const failures = results.filter((r) => !r.success);
      expect(failures).toHaveLength(1);
    });
  });
});
