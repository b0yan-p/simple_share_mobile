import { groupPath } from '../../groups/models/group-route';
import { inject, Injectable } from '@angular/core';
import { TokenStorageService } from 'src/app/auth/services/token-storage.service';
import { BaseService } from 'src/app/core/services/base.service';
import {
  Activity,
  ActivityEntityType,
  ActivityExpenseData,
  ActivityExpenseUpdateData,
  ActivityListItem,
  ActivityMemberData,
  ActivitySettleUpData,
  ActivityTitlePart,
  ActivityType,
} from '../models/activity.model';

@Injectable({
  providedIn: 'root',
})
export class ActivityService extends BaseService<ActivityListItem> {
  storageService = inject(TokenStorageService);

  protected override get ctrlApi() {
    return 'activity';
  }

  protected override get listApi() {
    return 'me';
  }

  protected override customListMap(items: Activity[]): ActivityListItem[] {
    return items.map((e) => {
      const titleParts = this.createTitleParts(e);
      return {
        id: e.id,
        createdAt: e.createdAt,
        title: titleParts.map((part) => part.text).join(''),
        titleParts,
        description: '',
        details: { ...e },
      };
    });
  }

  /** Resolves the in-app route to open when an activity row is tapped. */
  public resolveNavigation(item: Activity): string[] {
    const groupDetailsPath = groupPath('groups', item.groupId, 'details');

    switch (item.entityType) {
      case ActivityEntityType.Expense:
        // A deleted expense is filtered out by the backend, so its detail page would 404.
        return item.type === ActivityType.ExpenseDeleted
          ? groupDetailsPath
          : groupPath('activities', item.groupId, 'expenses', item.entityId, 'details');

      case ActivityEntityType.SettleUp:
        // A settle up is stored as an expense row, so it shares the expense detail route.
        return groupPath('activities', item.groupId, 'expenses', item.entityId, 'details');

      case ActivityEntityType.Member:
        return groupDetailsPath;

      default:
        return groupDetailsPath;
    }
  }

  private createTitleParts(item: Activity): ActivityTitlePart[] {
    switch (item.entityType) {
      case ActivityEntityType.Expense:
        return this.generateExpenseTitle(item);

      case ActivityEntityType.SettleUp:
        return this.generateSettleTitle(item);

      case ActivityEntityType.Member:
        return this.generateMemberTitle(item);
    }
  }

  private generateExpenseTitle(item: Activity): ActivityTitlePart[] {
    const expenseItem = (item.data as ActivityExpenseData).description;

    switch (item.type) {
      case ActivityType.ExpenseCreated:
        return this.withGroup(
          item,
          [this.bold(item.actorName), this.plain(` added "${expenseItem}"`)],
          'to',
        );

      case ActivityType.ExpenseUpdated: {
        const data: ActivityExpenseUpdateData = item.data as any;

        return this.withGroup(item, [
          this.bold(item.actorName),
          this.plain(` updated ${data.changedFields.join(' and ')}`),
        ]);
      }

      case ActivityType.ExpenseDeleted:
        return this.withGroup(
          item,
          [this.bold(item.actorName), this.plain(` deleted "${expenseItem}"`)],
          'from',
        );

      default:
        return [];
    }
  }

  private generateSettleTitle(item: Activity): ActivityTitlePart[] {
    const data: ActivitySettleUpData = item.data as any;
    return this.withGroup(item, [
      this.bold(data.fromMemberName),
      this.plain(` paid ${data.toMemberName}`),
    ]);
  }

  private generateMemberTitle(item: Activity): ActivityTitlePart[] {
    const data = item.data as ActivityMemberData;

    if (item.type === ActivityType.MemberAddedToGroup)
      return this.withGroup(
        item,
        [this.bold(item.actorName), this.plain(` added ${data.targetMemberName}`)],
        'to',
      );
    else
      return this.withGroup(
        item,
        [this.bold(item.actorName), this.plain(` removed ${data.targetMemberName}`)],
        'from',
      );
  }

  private withGroup(
    item: Activity,
    parts: ActivityTitlePart[],
    preposition = 'in',
  ): ActivityTitlePart[] {
    return [
      ...parts,
      this.plain(` ${preposition} "`),
      this.bold(item.groupName ?? 'null'),
      this.plain('"'),
    ];
  }

  private bold(text: string): ActivityTitlePart {
    return { text, bold: true };
  }

  private plain(text: string): ActivityTitlePart {
    return { text, bold: false };
  }
}

/*
    1. Expense
        - Add       - John added "Water" in "Group 1"
                        (You owe $7.34)
                        (Yesterday, 23:30)

        - Update    -  John updated (description/amount/involved user)
                        (You owe BAM 10.22)
                        (Yesterday, 23:30)

        - Delete    - You deleted "Water" from "Group 1"
                        (You get back $4)
                        (Yesterday, 23:30)

    2. Settle
        - USER_A paid USER_B - You paid John in "Group 1"
                                    (You paid $0.18)
                                    (2 days ago, 23:30)

    3. Members
        - Added new member      - You added John in "Group 1"
                                    (5 Jan, 23:30)

        - Removed group member  - John removed Michael from "Group 1"
                                    (10/12/2025, 23:30)

 
    # Type of messages
        1. {who} {action} {what} in {where} - You added "Ice cream" in "Group 1"  -> actions (add, delete, update)
        2. {who} {action} {whom} in {where} - John paid you in "Group 1" -> actions (paid)
        3. {who} {action} {what_member} to the group "Group 1" -> actions (add, remove)

*/
