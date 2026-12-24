# Kinds of monitors

The app asks each server in its own language, so "up" means more than an open port. The settings of
every kind are listed in `src/apps/status/monitor-types.ts`, the code is in `src/apps/status/probes/`.

A check is down when it takes longer than its timeout, when the connection is refused, or when the
answer is wrong or cannot be understood.

## Web

| Kind              | Up when                                                                         | Good to know                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| HTTP(S)           | The status code is accepted, and the text and JSON value are as expected        | Reads at most 1 MB, and only for a text or JSON check. Follows up to 10 redirects; headers and password are not sent to another host |
| WebSocket         | The handshake is completed                                                      | Then closes. No redirects                                                                                                            |
| gRPC health check | `grpc.health.v1.Health/Check` answers "serving"                                 | Without a service name, the server as a whole                                                                                        |
| TLS certificate   | The certificate is trusted, fits the host, and lasts longer than the given days | The host may be an address if the certificate names it                                                                               |

## Network

| Kind        | Up when                                                    | Good to know                                                                                                                                                 |
| ----------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ping (ICMP) | One answer arrives                                         | Asks every second until then. Uses the `ping` program, see below                                                                                             |
| TCP port    | The connection opens                                       | Nothing is sent                                                                                                                                              |
| DNS         | There is a record, and the expected value is in the answer | Addresses and names must match as a whole, other records (TXT, MX, …) contain the value. The DNS server can be `1.1.1.1`, `1.1.1.1:53`, `[::1]:53` or a name |
| SSH         | The server names its version                               | Does not sign in                                                                                                                                             |
| FTP         | The greeting is 220                                        | Does not sign in; no FTPS                                                                                                                                    |
| NTP         | The clock is synchronised                                  |                                                                                                                                                              |
| SNMP v2c    | The OID has a value, and it is the expected one            | A wrong community looks like no answer: servers stay silent then                                                                                             |
| RADIUS      | The sign-in is accepted, or a second factor is asked for   | A refused sign-in is down, and says so. PAP only                                                                                                             |

## Containers

| Kind             | Up when                         | Good to know                                                                                                                                   |
| ---------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker container | It is running and not unhealthy | Containers of this machine, by name. The app has no access to Docker: it asks `infrastructure-helper`, which must be running. No response time |

## Games

| Kind              | Up when                                | Good to know                                                                                                                            |
| ----------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Minecraft Java    | The server list ping is answered       | Shows players, version and text. With port 25565 the SRV record `_minecraft._tcp` is used, as in the game. Needs Minecraft 1.7 or newer |
| Minecraft Bedrock | The server list ping is answered       | Shows the same                                                                                                                          |
| Steam game server | The server info (A2S_INFO) is answered | Use the query port, which is not always the game port                                                                                   |

## Databases

| Kind                 | Up when                                                                              | Good to know                                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL           | With a user name: it signs in and answers a query. Without: it is ready for sign-ins |                                                                                                                                                       |
| MySQL / MariaDB      | It greets                                                                            | Then tries to sign in as `system-status` without a password, which is refused: the server blocks computers that leave without trying. It may log this |
| Microsoft SQL Server | It answers the first packet (PRELOGIN)                                               | Does not sign in                                                                                                                                      |
| MongoDB              | It is a primary, secondary or arbiter                                                | Does not sign in                                                                                                                                      |
| Redis / Valkey       | It answers `PING`                                                                    | Down when it wants a password and none is set                                                                                                         |

## Mail and messaging

| Kind            | Up when                                                    | Good to know                                               |
| --------------- | ---------------------------------------------------------- | ---------------------------------------------------------- |
| SMTP            | It greets and accepts `EHLO`, after STARTTLS too if chosen | Sends no mail                                              |
| IMAP, POP3      | It greets                                                  | TLS from the start, or none; no STARTTLS. Does not sign in |
| MQTT            | The connection is accepted                                 | MQTT 3.1.1, not over WebSocket                             |
| AMQP / RabbitMQ | It starts the AMQP 0-9-1 handshake                         | Does not sign in                                           |
| Kafka           | The broker answers which versions it knows                 | Asks this one broker, not the cluster                      |

## Others

| Kind             | Up when                       |
| ---------------- | ----------------------------- |
| Push (heartbeat) | The other side called in time |
| Group            | Its monitors are up           |

## Limits and safety

- Only the owner creates monitors, so private addresses are allowed on purpose.
- Nothing a server sends leads to another host, except HTTP redirects and Minecraft's SRV record.
- Answers have a size limit, and texts of servers are shortened and cleaned before they are stored.
- Messages never contain passwords, also when the server repeats one.
- Without TLS, Redis and MQTT get the password in the open, and PostgreSQL if it asks for it that way.
- Ping needs no rights: Docker lets containers open ICMP sockets (`net.ipv4.ping_group_range`). That does
  not apply with `network_mode: host`, where the setting of the machine counts.
