# Inventory and apply

```typescript
await using hosts = resolveInventory(INVENTORY, {
  connectors: { k8s: (h) => new MyConnector({ name: h.name, host: h.host }) },
});
hosts.getByGroup('web');
hosts.getByTag('frontend');
hosts.getByName('web-1');
hosts.match('web-*');
hosts.getAll();
```

- Host `type` selects the connector (`ssh` default, `pod`); per-type `options` pass straight to the constructor.
- Vars merge: inventory → group → host.
- `apply(name, connector, fn)` returns `{ success, … }` and throws `ApplyError` on failure. `apply(name, connectors[], fn, { batchSize = 5, maxFailPercent })` runs parallel batches; past the threshold it throws `ApplyError` (an `AggregateError`) carrying per-host `results`. Below the threshold, inspect each result's `success` yourself.
