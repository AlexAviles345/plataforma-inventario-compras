package com.techdistribution.inventory.modules.logbook;

/** Acciones de negocio que la aplicación declara en la bitácora. */
public final class LogbookAction {

    public static final String PRODUCT_CREATED = "PRODUCT_CREATED";
    public static final String PRODUCT_UPDATED = "PRODUCT_UPDATED";
    public static final String STOCK_ADJUSTED = "STOCK_ADJUSTED";
    public static final String PRODUCT_DEACTIVATED = "PRODUCT_DEACTIVATED";
    public static final String PRODUCT_REACTIVATED = "PRODUCT_REACTIVATED";
    public static final String PRODUCT_CREATE_FAILED = "PRODUCT_CREATE_FAILED";
    public static final String PRODUCT_UPDATE_FAILED = "PRODUCT_UPDATE_FAILED";

    private LogbookAction() {
    }
}
