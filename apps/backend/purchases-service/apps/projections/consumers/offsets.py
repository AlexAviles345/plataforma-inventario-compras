from apps.projections.consumers.config import ConsumerGroupSpec


class OffsetMoveError(RuntimeError):
    """Kafka no aceptó el nuevo offset del grupo (por ejemplo, con consumidores activos)."""


def move_consumer_group_offsets(
    *,
    spec: ConsumerGroupSpec,
    watermarks: dict[int, int],
    bootstrap_servers: str,
    timeout_seconds: float = 30.0,
) -> dict[int, int]:
    """Deja el grupo del consumidor en watermark + 1 por partición.

    Así, al arrancar, el consumidor reproduce solo los eventos posteriores al
    snapshot. Kafka rechaza el cambio si el grupo tiene consumidores conectados, por
    eso la importación se hace con los consumidores de Purchases detenidos.
    Devuelve los offsets aplicados por partición.
    """
    from confluent_kafka import ConsumerGroupTopicPartitions, KafkaException, TopicPartition
    from confluent_kafka.admin import AdminClient

    offsets = {partition: watermark + 1 for partition, watermark in watermarks.items()}
    request = ConsumerGroupTopicPartitions(
        spec.consumer_group,
        [TopicPartition(spec.topic, partition, offset) for partition, offset in offsets.items()],
    )
    admin = AdminClient({"bootstrap.servers": bootstrap_servers})
    try:
        futures = admin.alter_consumer_group_offsets([request], request_timeout=timeout_seconds)
        result = futures[spec.consumer_group].result(timeout=timeout_seconds)
    except KafkaException as exc:
        raise OffsetMoveError(str(exc)) from exc
    except Exception as exc:
        raise OffsetMoveError(f"{type(exc).__name__}: {exc}") from exc
    failed = [tp for tp in result.topic_partitions if tp.error is not None]
    if failed:
        details = ", ".join(f"{tp.partition}: {tp.error}" for tp in failed)
        raise OffsetMoveError(f"Kafka rechazó el offset de las particiones {details}")
    return offsets
