# Modules

| Import | `/etc/config/*` | Key types |
| --- | --- | --- |
| `@sysopkit/openwrt/uci` | — | `serializeUci(config)`, `UciConfig`, `UciSection` |
| `@sysopkit/openwrt/uci/network` | `network` | `UciNetworkInterface`, `UciNetworkDevice`, `UciNetworkGlobals`, `UciNetworkRoute`, `UciNetworkRule`, `UciNetworkBridgeVlan` |
| `@sysopkit/openwrt/uci/dhcp` | `dhcp` | `UciDhcpDnsmasq`, `UciDhcpDhcp`, `UciDhcpOdhcp`, `UciDhcpHost`, `UciDhcpMatch`, `UciDhcpBoot` |
| `@sysopkit/openwrt/uci/firewall` | `firewall` | `UciFirewallDefault`, `UciFirewallZone`, `UciFirewallRule`, `UciFirewallForwarding` |
| `@sysopkit/openwrt/uci/wireless` | `wireless` | `UciWifiDevice`, `UciWifiIface` |
| `@sysopkit/openwrt/uci/dropbear` | `dropbear` | `UciDropbearDropbear` |
| `@sysopkit/openwrt/uci/system` | `system` | `UciSystemSystem`, `UciSystemTimeserver`, `UciSystemLed`, `UciSystemRDNSSD` |
| `@sysopkit/openwrt/uci/sqm` | `sqm` | `UciSqmQueue` |
| `@sysopkit/openwrt/uci/upnpd` | `upnpd` | `UciUpnpdConfig`, `UciUpnpdPermRule` |
