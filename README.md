# RailPulse 3D

Search-first railway timetable directory with the original 3D train visualization, camera controls, local device GPS and offline PWA caching. Train previews are **simulations**, not live positions. Train schedules are independent dataset snapshots, not verified current official schedules.

## Run locally
Node 22+.
```sh
npm run import
npm start
```
Open http://localhost:8080.

## Railway
Deploy this repository using the included Dockerfile. Import is performed at image build time; generated data is embedded in the runtime image. Redeploy without a cached import layer to refresh the snapshot. No paid train API or database is required. Official live GPS, native Android offline GNSS and actual track geometry are not integrated. Do not use for railway operations.

## Data sources
Primary: https://github.com/prasenjit-27/Indian-Railway-Data (MIT license as declared by source, unofficial; license served at /data-license). Fallback: https://github.com/datameet/railways (CC0, historical). Imported records are validated and deduplicated. Regions are grouped by origin station railway zone, not the entire route. Timetable dates may be stale. Verify against https://enquiry.indianrail.gov.in/mntes/ before travel.

## API
GET /api/health — source, import time, counts and live-feed status
GET /api/catalog — train directory
GET /api/trains/:number — station timetable and approximate station coordinates
GET /data-license — upstream dataset license

GPS remains on-device. No user location is uploaded. Offline support caches the catalog and previously opened train details after a successful visit.
