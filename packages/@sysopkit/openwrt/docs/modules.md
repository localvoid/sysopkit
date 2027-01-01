# Modules

One subpath per `/etc/config/*` file; each exports a config alias (`UciNetwork = UciXxxSection[]`), a section union, and per-section types whose `type:` literal must match the on-device section type exactly. Root `@sysopkit/openwrt/uci` exports only `serializeUci`, `UciConfig<T>`, `UciSection<T>` — there is no parser.

| Import | `/etc/config/*` | Section `type:` literals | Key types |
| --- | --- | --- | --- |
| `@sysopkit/openwrt/uci` | — | any (`UciSection<T>`) | `serializeUci(config)`, `UciConfig`, `UciSection` |
| `@sysopkit/openwrt/uci/network` | `network` | `interface`, `device`, `globals`, `route`, `rule`, `bridge-vlan` | `UciNetworkInterface`, `UciNetworkDevice`, `UciNetworkGlobals`, `UciNetworkRoute`, `UciNetworkRule`, `UciNetworkBridgeVlan` |
| `@sysopkit/openwrt/uci/dhcp` | `dhcp` | `dnsmasq`, `dhcp`, `odhcpd`-family sections typed as `odhcp`, `host`, `match`, `boot` | `UciDhcpDnsmasq`, `UciDhcpDhcp`, `UciDhcpOdhcp`, `UciDhcpHost`, `UciDhcpMatch`, `UciDhcpBoot` |
| `@sysopkit/openwrt/uci/firewall` | `firewall` | `default`, `zone`, `forwarding` (section union); `rule` type exported standalone as `UciFirewallRule` | `UciFirewallDefault`, `UciFirewallZone`, `UciFirewallRule`, `UciFirewallForwarding` |
| `@sysopkit/openwrt/uci/wireless` | `wireless` | `wifi-device`, `wifi-iface` | `UciWifiDevice`, `UciWifiIface` |
| `@sysopkit/openwrt/uci/dropbear` | `dropbear` | `dropbear` | `UciDropbearDropbear` |
| `@sysopkit/openwrt/uci/system` | `system` | `system`, `timeserver`, `led`, `rdnssd` | `UciSystemSystem`, `UciSystemTimeserver`, `UciSystemLed`, `UciSystemRDNSSD` |
| `@sysopkit/openwrt/uci/sqm` | `sqm` | `queue` | `UciSqmQueue` |
| `@sysopkit/openwrt/uci/upnpd` | `upnpd` | `upnpd`, `perm_rule` | `UciUpnpdConfig`, `UciUpnpdPermRule` |

Per-section `options`/`lists` fields are typed in source (`options: { proto?: string; … }`) — the `.d.ts` in the installed package is the field-level authority; this table is the routing map.
