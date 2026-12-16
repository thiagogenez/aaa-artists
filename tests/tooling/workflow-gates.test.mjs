import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { load } from "js-yaml";

const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
const workflowSource = readFileSync(".github/workflows/commit-style.yml", "utf8");
const workflow = load(workflowSource);
const checksWorkflow = load(readFileSync(".github/workflows/checks.yml", "utf8"));
const stagingWorkflow = load(readFileSync(".github/workflows/deploy-staging.yml", "utf8"));
const eventProposalWorkflow = load(
  readFileSync(".github/workflows/fetch-artist-events.yml", "utf8")
);

describe("development workflow gates", () => {
  it("keeps the full local gate explicit instead of installing a Git hook", () => {
    assert.equal(packageJson.scripts.prepare, undefined);
    assert.equal(packageJson.scripts["hooks:install"], undefined);
    assert.equal(
      packageJson.scripts["check:local"],
      "npm run check:quality && npm run test:tooling"
    );
  });

  it("validates the squash commit title without constraining intermediate commits", () => {
    const steps = workflow.jobs.commitlint.steps;
    const titleStep = steps.find((step) => step.name === "Check the pull request title");

    assert.ok(titleStep, "the pull request title must remain a required CI check");
    assert.match(titleStep.env.PR_TITLE, /github\.event\.pull_request\.title/);
    assert.match(titleStep.run, /commitlint/);
    assert.doesNotMatch(workflowSource, /--from|--to|Check every commit/);
  });

  it("keeps the PR-body validator available in its CI job", () => {
    const steps = workflow.jobs["description-standard"].steps;
    const checkoutIndex = steps.findIndex((step) => step.name === "Check out repository");
    const nodeIndex = steps.findIndex((step) => step.name === "Set up Node.js");
    const validationIndex = steps.findIndex(
      (step) => step.run === "node scripts/validate-pr-body.mjs"
    );

    assert.ok(checkoutIndex >= 0, "description-standard must check out the repository");
    assert.ok(nodeIndex > checkoutIndex, "Node setup must follow checkout");
    assert.ok(validationIndex > nodeIndex, "validation must follow checkout and Node setup");
    assert.equal(steps[checkoutIndex].with["persist-credentials"], false);
    assert.equal(steps[nodeIndex].with["node-version-file"], ".node-version");
  });

  it("keeps the enquiry round-trip in the browser CI job", () => {
    const steps = checksWorkflow.jobs.browser.steps;
    const buildIndex = steps.findIndex((step) => step.run === "npm run build:test");
    const roundTripIndex = steps.findIndex((step) => step.run === "npm run test:enquiry:run");

    assert.equal(
      packageJson.scripts["test:enquiry:run"],
      "node scripts/check-enquiry-roundtrip.mjs"
    );
    assert.ok(buildIndex >= 0, "the browser job must build the test export");
    assert.ok(roundTripIndex > buildIndex, "the enquiry round-trip must use the shared test build");
  });

  it("smoke-tests and promotes an isolated staging candidate transactionally", () => {
    const steps = stagingWorkflow.jobs.deploy.steps;
    const recordIndex = steps.findIndex(
      (step) => step.run === "node scripts/record-staging-version.mjs"
    );
    const uploadIndex = steps.findIndex(
      (step) => step.run === "node scripts/upload-staging-candidate.mjs"
    );
    const candidateSmokeIndex = steps.findIndex(
      (step) =>
        step.name === "Smoke-test inactive staging candidate" &&
        step.run === "npm run smoke:staging"
    );
    const promoteIndex = steps.findIndex(
      (step) => step.run === "node scripts/promote-staging-candidate.mjs"
    );
    const promotedSmokeIndex = steps.findIndex(
      (step) => step.name === "Smoke-test promoted staging" && step.run === "npm run smoke:staging"
    );

    assert.ok(recordIndex >= 0, "staging must record its current version before upload");
    assert.ok(uploadIndex > recordIndex, "staging must upload after recording its current version");
    assert.ok(candidateSmokeIndex > uploadIndex, "the inactive staging candidate must be tested");
    assert.ok(promoteIndex > candidateSmokeIndex, "staging must promote only the tested candidate");
    assert.ok(promotedSmokeIndex > promoteIndex, "the stable staging origin must be tested last");
    assert.equal(
      steps[candidateSmokeIndex].env.SMOKE_ORIGIN,
      `\${{ steps.candidate.outputs.preview_url }}`
    );
    assert.equal(
      steps[promotedSmokeIndex].env.SMOKE_ORIGIN,
      `\${{ steps.candidate.outputs.staging_url }}`
    );
    assert.equal(
      stagingWorkflow.jobs.deploy.environment.url,
      `\${{ steps.candidate.outputs.staging_url }}`
    );
  });

  it("keeps every staging version command isolated from production", () => {
    for (const script of [
      "scripts/record-staging-version.mjs",
      "scripts/upload-staging-candidate.mjs",
      "scripts/promote-staging-candidate.mjs",
    ]) {
      const source = readFileSync(script, "utf8");
      assert.match(source, /STAGING_TARGET/);
      assert.doesNotMatch(source, /PRODUCTION_TARGET/);
      assert.doesNotMatch(source, /["']--env["'],\s*["']production["']/);
    }

    const uploadSource = readFileSync("scripts/upload-staging-candidate.mjs", "utf8");
    const promoteSource = readFileSync("scripts/promote-staging-candidate.mjs", "utf8");
    for (const source of [uploadSource, promoteSource]) {
      assert.match(source, /"--name",\s*STAGING_TARGET\.workerName/);
      assert.match(source, /"--env",\s*STAGING_TARGET\.environment/);
    }
  });

  it("keeps one rolling event proposal and cleans up only what it created (#223)", () => {
    const steps = eventProposalWorkflow.jobs.propose.steps;
    const checkout = steps.find((step) => step.name === "Check out repository");
    const publish = steps.find((step) => step.name === "Publish the rolling proposal");
    const close = steps.find((step) => step.name === "Close the proposal when nothing is new");

    assert.deepEqual(eventProposalWorkflow.permissions, {});
    assert.deepEqual(eventProposalWorkflow.jobs.propose.permissions, {
      contents: "write",
      "pull-requests": "write",
    });
    assert.equal(checkout.with["persist-credentials"], false);

    // One fixed branch, force-pushed; an open proposal is updated, not duplicated.
    assert.match(publish.run, /branch="bot\/artist-events"\n/);
    assert.doesNotMatch(publish.run, /date -u/);
    assert.match(publish.run, /gh auth setup-git/);
    assert.match(publish.run, /git push --force origin "\$branch"/);
    assert.match(publish.run, /gh pr list --head "\$branch" --state open/);
    assert.match(
      publish.run,
      /if \[ -n "\$open_pr" \]; then\n\s+gh pr edit "\$open_pr" --title "\$title"/
    );
    assert.match(publish.run, /gh pr create \\\n\s+--draft/);
    // The title is a Conventional Commit the pull-request checks accept.
    assert.match(
      publish.run,
      /title="chore\(events\): propose \$\{PROPOSED\} upcoming gig\$\{plural\}"/
    );
    // Someone's own commit on the proposal is never overwritten.
    assert.match(publish.run, /git log -1 --format=%ae FETCH_HEAD\)" != "\$bot_email"/);
    assert.ok(
      publish.run.indexOf("FETCH_HEAD") < publish.run.indexOf("git push --force"),
      "the authorship check must run before the force-push"
    );

    // Cleanup removes the branch only when this run created it and no pull request uses it,
    // and stays armed until the pull request is created or updated.
    assert.match(publish.run, /trap cleanup_branch ERR/);
    assert.match(
      publish.run,
      /if \[ "\$remote_exists" = false \] && \[ -z "\$open_pr" \]; then[\s\S]*git push origin --delete "\$branch" \|\| true/
    );
    assert.ok(
      publish.run.indexOf("git push --force") < publish.run.indexOf("gh pr create"),
      "the proposal branch must be pushed before its pull request is opened"
    );
    assert.ok(
      publish.run.indexOf("gh pr create") < publish.run.indexOf("trap - ERR"),
      "cleanup must remain armed until the proposal is published"
    );

    // Nothing new closes the open proposal, unless a source failed or someone else committed.
    assert.equal(close.if, "steps.propose.outputs.proposed == '0'");
    assert.match(close.run, /if \[ "\$PROBLEMS" != "0" \]; then[\s\S]*exit 0/);
    assert.match(close.run, /has commits by someone else[\s\S]*exit 0/);
    assert.match(close.run, /gh pr close "\$open_pr" --delete-branch/);
    assert.ok(
      close.run.indexOf('"$PROBLEMS" != "0"') < close.run.indexOf("gh pr close"),
      "a failing source must keep the proposal open"
    );
  });

  it("runs the proposal steps against fake git and gh in every case (#223)", async () => {
    const { execFileSync } = await import("node:child_process");
    const { chmodSync, mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const steps = eventProposalWorkflow.jobs.propose.steps;
    const publish = steps.find((step) => step.name === "Publish the rolling proposal").run;
    const close = steps.find((step) => step.name === "Close the proposal when nothing is new").run;
    const bot = "41898282+github-actions[bot]@users.noreply.github.com";
    const dir = mkdtempSync(join(tmpdir(), "proposal-steps-"));
    const log = join(dir, "calls.log");
    // Each fake logs its call and answers from FAKE_* variables.
    const fakes = {
      git: `echo "git $*" >> "$LOG"
case "$1" in
  ls-remote) [ "$FAKE_REMOTE" = yes ] ;;
  log) echo "$FAKE_TIP" ;;
esac`,
      gh: `echo "gh $*" >> "$LOG"
case "$1 $2" in
  "pr list") echo "$FAKE_OPEN_PR" ;;
  "pr view") echo "$FAKE_AUTHORS" ;;
  "pr create") [ "$FAKE_CREATE_FAILS" != yes ] ;;
esac`,
    };
    for (const [name, body] of Object.entries(fakes)) {
      writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`);
      chmodSync(join(dir, name), 0o755);
    }
    const run = (script, fake) => {
      writeFileSync(log, "");
      let failed = false;
      try {
        execFileSync("bash", ["-c", script], {
          env: {
            PATH: `${dir}:${process.env.PATH}`,
            LOG: log,
            PROPOSED: "2",
            PROBLEMS: "0",
            ...fake,
          },
          stdio: "pipe",
        });
      } catch {
        failed = true;
      }
      return { failed, calls: readFileSync(log, "utf8") };
    };

    const first = run(publish, { FAKE_REMOTE: "no", FAKE_OPEN_PR: "" });
    assert.match(first.calls, /git push --force origin bot\/artist-events/);
    assert.match(
      first.calls,
      /gh pr create --draft --base main --head bot\/artist-events --title chore\(events\): propose 2 upcoming gigs/
    );

    const second = run(publish, { FAKE_REMOTE: "yes", FAKE_TIP: bot, FAKE_OPEN_PR: "301" });
    assert.match(second.calls, /git push --force origin bot\/artist-events/);
    assert.match(second.calls, /gh pr edit 301 --title chore\(events\): propose 2 upcoming gigs/);
    assert.doesNotMatch(second.calls, /gh pr create/, "a second run updates the open proposal");

    const edited = run(publish, {
      FAKE_REMOTE: "yes",
      FAKE_TIP: "thiago@example.com",
      FAKE_OPEN_PR: "301",
    });
    assert.equal(edited.failed, false);
    assert.doesNotMatch(edited.calls, /git push|gh pr (edit|create)/, "someone's commit is kept");

    const newFails = run(publish, {
      FAKE_REMOTE: "no",
      FAKE_OPEN_PR: "",
      FAKE_CREATE_FAILS: "yes",
    });
    assert.equal(newFails.failed, true);
    assert.match(newFails.calls, /git push origin --delete bot\/artist-events/);

    const oldFails = run(publish, {
      FAKE_REMOTE: "yes",
      FAKE_TIP: bot,
      FAKE_OPEN_PR: "",
      FAKE_CREATE_FAILS: "yes",
    });
    assert.equal(oldFails.failed, true);
    assert.doesNotMatch(oldFails.calls, /--delete/, "a branch this run did not create stays");

    const nothingNew = run(close, { FAKE_OPEN_PR: "301", FAKE_AUTHORS: bot });
    assert.match(nothingNew.calls, /gh pr close 301 --delete-branch/);
    assert.doesNotMatch(
      run(close, { FAKE_OPEN_PR: "301", FAKE_AUTHORS: bot, PROBLEMS: "1" }).calls,
      /pr close/
    );
    assert.doesNotMatch(
      run(close, { FAKE_OPEN_PR: "301", FAKE_AUTHORS: `${bot} thiago@example.com` }).calls,
      /pr close/
    );
    assert.doesNotMatch(run(close, { FAKE_OPEN_PR: "" }).calls, /pr close/);
  });

  it("writes a proposal body that passes the pull-request description check (#223)", async () => {
    const { execFileSync } = await import("node:child_process");
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { validatePrBody } = await import("../../scripts/validate-pr-body.mjs");
    const path = join(mkdtempSync(join(tmpdir(), "proposal-")), "proposal.md");
    // No source keys: nothing is queried and nothing is written, only the body.
    const env = { ...process.env, SKIDDLE_API_KEY: "", BANDSINTOWN_APP_ID: "", GITHUB_OUTPUT: "" };
    execFileSync("node", ["scripts/fetch-artist-events.mjs", "--pr-body", path], { env });
    const body = readFileSync(path, "utf8");
    assert.deepEqual(validatePrBody(body), []);
    assert.match(body, /^Refs #223$/m);
    assert.doesNotMatch(body, /^## Proposed artist events/m, "report headings sit inside Change");
  });
});
