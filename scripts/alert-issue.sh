#!/usr/bin/env bash
# Keep one open issue in step with REPORT: open it, update it when the problems change, close it when
# REPORT is empty. Needs GH_TOKEN and GH_REPO; ASSIGNEE is optional.
set -euo pipefail

LABEL=masjidal-alert
TITLE='Masjidal Iqamah times need attention'
report=${REPORT:-}

number=$(gh issue list --state open --label "$LABEL" --limit 1 --json number --jq '.[0].number // empty')

if [ -z "$report" ]; then
  if [ -n "$number" ]; then gh issue close "$number" --comment 'All fixed: the latest check found no problems.'; fi
  exit 0
fi

if [ -z "$number" ]; then
  gh label create "$LABEL" --color D93F0B --description 'Raised by the daily Masjidal check' --force
  url=$(gh issue create --title "$TITLE" --label "$LABEL" --body "$report")
  echo "Opened $url"
  # Assigning makes sure someone is notified, but must not lose the alert if it is not possible
  if [ -n "${ASSIGNEE:-}" ]; then gh issue edit "$url" --add-assignee "$ASSIGNEE" || echo "::warning::Could not assign $ASSIGNEE"; fi
elif [ "$(gh issue view "$number" --json body --jq .body | tr -d '\r')" != "$report" ]; then
  gh issue edit "$number" --body "$report"
  gh issue comment "$number" --body "The problems have changed. Now:

$report"
fi
