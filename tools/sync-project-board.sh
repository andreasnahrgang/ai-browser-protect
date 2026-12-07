#!/bin/bash
# Syncs the GitHub Project board "Privacy Guardrail — Enterprise & Compliance"
# (andreasnahrgang/projects/3) with issue state in both directions:
#   issue closed   -> Status Done
#   issue reopened -> Status Backlog
# Run manually or via automation.
set -uo pipefail

OWNER="andreasnahrgang"
PROJECT_NUMBER=3
DRY="${1:-}"

meta="$(gh api graphql -f query='
query{ user(login:"'"$OWNER"'"){ projectV2(number:'"$PROJECT_NUMBER"'){
  id
  fields(first:30){ nodes{
    __typename
    ... on ProjectV2Field { id name }
    ... on ProjectV2SingleSelectField { id name options { id name } }
  } } } } }')" || { echo "sync-board: project query failed"; exit 1; }

PROJECT_ID="$(jq -r '.data.user.projectV2.id' <<<"$meta")"
STATUS_FIELD_ID="$(jq -r '[.data.user.projectV2.fields.nodes[] | select(.name=="Status")][0].id' <<<"$meta")"
DONE_OPTION_ID="$(jq -r '[.data.user.projectV2.fields.nodes[] | select(.name=="Status")][0].options[] | select(.name=="Done").id' <<<"$meta")"
BACKLOG_OPTION_ID="$(jq -r '[.data.user.projectV2.fields.nodes[] | select(.name=="Status")][0].options[] | select(.name=="Backlog").id' <<<"$meta")"

if [ -z "$PROJECT_ID" ] || [ "$PROJECT_ID" = "null" ] || [ -z "$DONE_OPTION_ID" ] || [ "$DONE_OPTION_ID" = "null" ] || [ -z "$BACKLOG_OPTION_ID" ] || [ "$BACKLOG_OPTION_ID" = "null" ]; then
  echo "sync-board: project metadata incomplete"
  exit 1
fi

cursor=""
moved=0
failed=0
while :; do
  if [ -z "$cursor" ]; then
    ARGS=(-F first=100)
  else
    ARGS=(-F first=100 -f after="$cursor")
  fi
  page="$(gh api graphql "${ARGS[@]}" -f query='
query($first:Int!$after:String){ user(login:"'"$OWNER"'"){ projectV2(number:'"$PROJECT_NUMBER"'){
  items(first:$first,after:$after){
    pageInfo{ endCursor hasNextPage }
    nodes{
      id
      fieldValues(first:30){ nodes{
        __typename
        ... on ProjectV2ItemFieldSingleSelectValue{ name field{ ... on ProjectV2FieldCommon{ name } } }
      } }
      content{ __typename ... on Issue{ number state repository{ nameWithOwner } } }
    } } } } }')" || { echo "sync-board: items query failed"; exit 1; }

  hasNext="$(jq -r '.data.user.projectV2.items.pageInfo.hasNextPage' <<<"$page")"
  cursor="$(jq -r '.data.user.projectV2.items.pageInfo.endCursor' <<<"$page")"

  while IFS=$'\t' read -r item_id repo num target; do
    if [ "$target" = "done" ]; then
      option_id="$DONE_OPTION_ID"; label="Done"
    else
      option_id="$BACKLOG_OPTION_ID"; label="Backlog"
    fi
    if [ "$DRY" = "--dry-run" ]; then
      echo "would move $repo#$num -> $label"
      moved=$((moved+1))
    else
      if gh api graphql -f projectId="$PROJECT_ID" -f itemId="$item_id" \
           -f fieldId="$STATUS_FIELD_ID" -f optionId="$option_id" -f query='
mutation($projectId:ID!$itemId:ID!$fieldId:ID!$optionId:String!){
  updateProjectV2ItemFieldValue(input:{
    projectId:$projectId, itemId:$itemId, fieldId:$fieldId,
    value:{ singleSelectOptionId:$optionId }
  }){ projectV2Item{ id } } }' >/dev/null 2>&1; then
        echo "moved $repo#$num -> $label"
        moved=$((moved+1))
      else
        echo "FAILED $repo#$num" >&2
        failed=$((failed+1))
      fi
    fi
  done < <(jq -r '
    .data.user.projectV2.items.nodes[]
    | select(.content.__typename=="Issue")
    | ([.fieldValues.nodes[] | select(.field.name=="Status") | .name][0] // "NO-STATUS") as $s
    | (if (.content.state=="CLOSED" and $s != "Done") then "done"
       elif (.content.state=="OPEN" and $s == "Done") then "backlog"
       else empty end) as $target
    | [.id, .content.repository.nameWithOwner, (.content.number|tostring), $target] | @tsv' <<<"$page")

  [ "$hasNext" = "false" ] && break
done

echo "sync-board: $moved item(s) $([ "$DRY" = "--dry-run" ] && echo 'to align' || echo 'aligned')"

# A failed mutation must turn the job red: green has to mean "board is consistent".
if [ "$failed" -gt 0 ]; then
  echo "sync-board: $failed item(s) failed" >&2
  exit 1
fi
