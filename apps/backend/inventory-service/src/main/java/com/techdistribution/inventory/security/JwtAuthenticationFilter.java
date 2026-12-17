package com.techdistribution.inventory.security;

import com.techdistribution.inventory.common.api.ApiException;
import com.techdistribution.inventory.common.web.ErrorResponseWriter;
import com.techdistribution.inventory.modules.projection.UserAccessVerifier;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.UrlPathHelper;

/**
 * Protege todo {@code /api/inventory/**} salvo el schema OpenAPI (y su
 * {@code /swagger-config}). Decide sobre la ruta ya decodificada, sin parámetros
 * de matriz ({@code ;x=1}) ni barras repetidas, igual que la resuelve Spring MVC,
 * para que esas variantes no esquiven el filtro. Vuelve a validar
 * el JWT aunque el Gateway ya lo haya hecho y nunca confía en headers x-user-*.
 * Solo ADMIN e INVENTORY_MANAGER con un token del sistema INVENTORY pasan, y el
 * usuario debe estar activo en la proyección local (ver {@link UserAccessVerifier}).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    public static final String ACTOR_ATTRIBUTE = JwtAuthenticationFilter.class.getName() + ".actor";
    private static final String PROTECTED_PREFIX = "/api/inventory";
    private static final String OPENAPI_PATH = "/api/inventory/openapi.json";
    /** Configuración que Swagger UI pide junto al schema. */
    private static final String SWAGGER_CONFIG_PATH = OPENAPI_PATH + "/swagger-config";
    private static final Set<String> ALLOWED_ROLES = Set.of("ADMIN", "INVENTORY_MANAGER");
    private static final Pattern BEARER = Pattern.compile("^Bearer ([^\\s]+)$", Pattern.CASE_INSENSITIVE);
    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);
    /** Decodifica la ruta, quita el contenido tras ";" y colapsa "//" (valores por defecto). */
    private static final UrlPathHelper PATHS = new UrlPathHelper();

    private final AccessTokenVerifier verifier;
    private final UserAccessVerifier userAccess;
    private final ErrorResponseWriter errorWriter;

    public JwtAuthenticationFilter(
            AccessTokenVerifier verifier, UserAccessVerifier userAccess, ErrorResponseWriter errorWriter) {
        this.verifier = verifier;
        this.userAccess = userAccess;
        this.errorWriter = errorWriter;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        // Se protege si cualquiera de las dos lecturas de la ruta cae bajo el prefijo:
        // la de Spring MVC (decodificada, sin ";..." ni "//") y la ya normalizada por
        // el contenedor (servletPath + pathInfo, que además resuelve "..").
        String pathInfo = request.getPathInfo();
        String containerPath = request.getServletPath() + (pathInfo == null ? "" : pathInfo);
        return !requiresToken(PATHS.getPathWithinApplication(request)) && !requiresToken(containerPath);
    }

    private static boolean requiresToken(String path) {
        boolean isProtected = path.equals(PROTECTED_PREFIX) || path.startsWith(PROTECTED_PREFIX + "/");
        return isProtected && !path.equals(OPENAPI_PATH) && !path.equals(SWAGGER_CONFIG_PATH);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        try {
            request.setAttribute(ACTOR_ATTRIBUTE, authenticate(request.getHeader(HttpHeaders.AUTHORIZATION)));
        } catch (ApiException exception) {
            errorWriter.write(response, exception);
            return;
        }
        chain.doFilter(request, response);
    }

    private AuthenticatedActor authenticate(String authorization) {
        if (authorization == null || authorization.isBlank()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "AUTHENTICATION_REQUIRED", "Token no proporcionado");
        }
        Matcher matcher = BEARER.matcher(authorization);
        if (!matcher.matches()) {
            throw invalidToken();
        }
        AuthenticatedActor actor;
        try {
            actor = verifier.verify(matcher.group(1));
        } catch (InvalidTokenException exception) {
            log.debug("Token rechazado: {}", exception.getMessage());
            throw invalidToken();
        }
        if (!"INVENTORY".equals(actor.system())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Token emitido para otro sistema");
        }
        if (!ALLOWED_ROLES.contains(actor.role())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "No tienes permiso para esta operación");
        }
        userAccess.verify(actor);
        return actor;
    }

    private static ApiException invalidToken() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_TOKEN", "Token inválido o expirado");
    }
}
