# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.1] - 2026-12-21

### Security

- The `POST /url-preview-field/url-metadata` route no longer has authentication turned off (`auth: false`). It now requires an authenticated admin session. Previously, anyone who could reach the Strapi server could make it fetch arbitrary URLs, including localhost, private network and cloud metadata addresses. **All users should upgrade.**
- Metadata fetches only allow public `http`/`https` URLs. Targets that resolve to loopback, private, link-local, CGNAT, multicast or other reserved addresses are refused. This is checked at connect time and on every redirect hop.
- Metadata fetches now have a 10 second timeout and a 5 MB response size limit.
- Error responses return generic messages ("URL is not allowed", "Could not fetch URL") instead of raw fetch errors that revealed internal ports and response statuses.

### Changed

- The admin field now calls the metadata route with Strapi's `useFetchClient`, so the admin session token is sent with the request.
- The admin field shows the server's error message instead of an empty preview card.
- KQED and JW Player IDs are URL-encoded when building API requests.

### Fixed

- README install instructions now use the published scoped package name, `@uptechworks/url-preview-field`.

## [0.2.0] - 2026-09-09

### Added

- Previews for JW Player media. A bare 8-character media ID is normalized to its `cdn.jwplayer.com` manifest URL, and metadata comes from the KQED video API.
- Previews for KQED radio segment share URLs (`kqed.org/radio/search/...`), shown as a segment card with summary bullets and air date.

## [0.1.0] - 2025-07-25

### Added

- Initial release: a custom URL field for Strapi 5 that shows a social share preview card with the page's title, image and domain.
- Server route that fetches a URL and reads its Open Graph and Twitter card metadata.

[0.2.1]: https://github.com/uptech/strapi-url-preview-field/compare/3587e84...v0.2.1
[0.2.0]: https://github.com/uptech/strapi-url-preview-field/compare/6b6c6cf...3587e84
[0.1.0]: https://github.com/uptech/strapi-url-preview-field/commit/6b6c6cf
