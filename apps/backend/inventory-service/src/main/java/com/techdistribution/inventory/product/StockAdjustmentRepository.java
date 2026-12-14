package com.techdistribution.inventory.product;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface StockAdjustmentRepository extends JpaRepository<StockAdjustment, UUID> {

    Page<StockAdjustment> findByProductId(UUID productId, Pageable pageable);

    List<StockAdjustment> findByProductIdOrderByProductVersionAsc(UUID productId);
}
