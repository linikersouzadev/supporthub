# Suggested commit sequence — Prompt 01

1. `chore: initialize supporthub monorepo`
2. `chore: configure shared typescript linting and formatting`
3. `feat(db): configure postgres and prisma foundation`
4. `feat(api): add health readiness and error handling`
5. `feat(web): add technical foundation screen and api health query`
6. `test: cover foundation api web and database health`
7. `ci: add quality security and e2e pipeline`
8. `docs: record initial architecture decisions`

Keep future commits small enough that architecture or rule changes can be reviewed independently.
