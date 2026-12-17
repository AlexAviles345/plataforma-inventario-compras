package com.techdistribution.inventory.modules.product.repository;

import com.techdistribution.inventory.modules.product.entity.StockAdjustment;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StockAdjustmentRepository extends JpaRepository<StockAdjustment, UUID> {

    Page<StockAdjustment> findByProductId(UUID productId, Pageable pageable);

    List<StockAdjustment> findByProductIdOrderByProductVersionAsc(UUID productId);
}
