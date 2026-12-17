package com.techdistribution.inventory.modules.product.dto;

import com.techdistribution.inventory.common.api.UtcTimestamps;
import com.techdistribution.inventory.modules.product.entity.StockAdjustment;
import java.util.Map;
import java.util.UUID;

/** Public audit history; actor names come exclusively from the local projection. */
public record StockAdjustmentView(
        UUID id, long productVersion, String adjustmentType, long previousStock,
        long newStock, long delta, String reason, UUID actorUserId, String actorName,
        UUID requestId, String createdAt) {

    public static StockAdjustmentView from(StockAdjustment adjustment, Map<UUID, String> names) {
        return new StockAdjustmentView(adjustment.getId(), adjustment.getProductVersion(),
                adjustment.getAdjustmentType(), adjustment.getPreviousStock(), adjustment.getNewStock(),
                adjustment.getDelta(), adjustment.getReason(), adjustment.getActorUserId(),
                names.get(adjustment.getActorUserId()), adjustment.getRequestId(),
                UtcTimestamps.format(adjustment.getCreatedAt()));
    }
}
